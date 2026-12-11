/* Host doubles for the SDK entry points used by main.c. */
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define pico_board_cmake_set(name, value)
#define pico_board_cmake_set_default(name, value)
#include "general_pd_rp2040.h"
#include "tusb_config.h"

#define XIP_BASE 0x10000000u
#define FLASH_PAGE_SIZE 256u
#define FLASH_SECTOR_SIZE 4096u
#define ADC_CS_ERR_BITS (1u << 9)
#define count_of(array) (sizeof(array) / sizeof((array)[0]))
#define TEST_EFUSE_FLT_PIN 12u
#define GPIO_IRQ_EDGE_FALL 4u
#define GPIO_IRQ_EDGE_RISE 8u
enum { GPIO_IN, GPIO_OUT, GPIO_FUNC_I2C, TUSB_ROLE_DEVICE, TUSB_SPEED_FULL };
typedef struct { int role, speed; } tusb_rhport_init_t;
static struct { uint32_t cs; } adc_regs;
#define adc_hw (&adc_regs)
#define i2c0 0

static uint32_t now_ms;
static unsigned test_core, adc_core_mask, usb_core_mask, watchdog_core_mask;
static void (*on_sleep)(uint32_t);
static void (*on_idle)(void);
static bool flash_lockout_available;
static unsigned get_core_num(void) { return test_core; }
static void (*launch_core1)(void (*)(void));
static inline void multicore_launch_core1(void (*entry)(void)) { launch_core1(entry); }
static bool gpio_state[30];
static uint32_t irq_events[30];
static void (*gpio_irq_callback)(unsigned, uint32_t);
static uint16_t adc_values[4];
static unsigned adc_channel;
static bool i2c_ok, pd_i2c_ok, pd_auto_contract;
static unsigned pd_requests;
static bool corrupt_live_current_readback;
static unsigned live_writes[8];
static uint8_t converter_registers[8], pd_registers[10], read_register;
static char cdc_reply[CFG_TUD_CDC_TX_BUFSIZE + 1];
static uint8_t flash_data[3 * FLASH_SECTOR_SIZE];
static unsigned flash_programs, flash_erases;
static size_t flash_program_bytes;
static uint32_t flash_erase_ms;
/* A negative override follows the hardware EN clamps. */
static int en_override;
static unsigned mode_off_writes;
static unsigned bridge_enable_edges;
static uint32_t bridge_disabled_at, bridge_enabled_at, direction_changed_at;
static bool unsafe_direction_change;
static uint64_t peak_live_ref_product;
static uint32_t en_requested_at, en_rise_delay_ms;
#define FLASH_VIEW(offset) (flash_data + ((offset) - (PICO_FLASH_SIZE_BYTES - sizeof flash_data)))

static uint32_t get_absolute_time(void) { return now_ms; }
static uint32_t to_ms_since_boot(uint32_t time) { return time; }
static uint32_t time_us_32(void) { return now_ms * 1000u; }
static void sleep_ms(uint32_t delay) {
  now_ms += delay;
  if (on_sleep) on_sleep(delay);
}
static void gpio_put(unsigned pin, bool value) {
  bool was_high = gpio_state[pin];
  gpio_state[pin] = value;
  if (pin == PD_PERMISSION_PIN && value && !was_high) en_requested_at = now_ms;
  if (pin == PD_BRIDGE_EN_PIN && value != was_high) {
    if (value) {
      ++bridge_enable_edges;
      bridge_enabled_at = now_ms;
    } else bridge_disabled_at = now_ms;
  }
  if (pin == PD_TEC_DIR_PIN && value != was_high) {
    direction_changed_at = now_ms;
    unsafe_direction_change |= gpio_state[PD_BRIDGE_EN_PIN] ||
                               gpio_state[PD_PERMISSION_PIN] || adc_values[1] > 128u; /* About 0.90 V. */
  }
  if (pin == PD_PERMISSION_PIN && was_high && !value) {
    /* EN low resets the TPS55289 registers. */
    const uint8_t defaults[] = {0xA4, 0x01, 0xE4, 0x01, 0x03, 0xE0, 0x20, 0x03};
    memcpy(converter_registers, defaults, sizeof defaults);
  }
  uint32_t event = value ? GPIO_IRQ_EDGE_RISE : GPIO_IRQ_EDGE_FALL;
  if (was_high != value && gpio_irq_callback && (irq_events[pin] & event)) gpio_irq_callback(pin, event);
}
static void gpio_set_irq_enabled(unsigned pin, uint32_t events, bool enabled) {
  irq_events[pin] = enabled ? events : 0;
}
static void gpio_set_irq_enabled_with_callback(unsigned pin, uint32_t events, bool enabled,
                                               void (*callback)(unsigned, uint32_t)) {
  gpio_set_irq_enabled(pin, events, enabled);
  gpio_irq_callback = callback;
}
static bool gpio_get(unsigned pin) {
  if (pin == PD_DRIVER_EN_SENSE_PIN) {
    if (en_override >= 0) return en_override != 0;
    return gpio_state[PD_PERMISSION_PIN] && now_ms - en_requested_at >= en_rise_delay_ms;
  }
  return gpio_state[pin];
}
static void adc_select_input(unsigned channel) { adc_channel = channel; }
static uint16_t adc_read(void) {
  adc_core_mask |= 1u << test_core;
  return adc_values[adc_channel];
}

static int i2c_write_timeout_us(int bus, uint8_t address, const uint8_t *data, size_t size,
                                bool restart, unsigned timeout) {
  (void)bus; (void)restart; (void)timeout;
  if (address == 0x08) {
    if (!pd_i2c_ok || data[0] + size - 1 > sizeof pd_registers) return -1;
    read_register = data[0];
    if (size == 2 && read_register < sizeof pd_registers) pd_registers[read_register] = data[1];
    if (size == 2 && read_register == 9 && data[1] == 1) {
      ++pd_requests;
      if (pd_auto_contract) {
        unsigned select = pd_registers[8] >> 4;
        unsigned index = select >= 8 ? select - 4 : select;
        if (index >= 1 && index <= 6 && (pd_registers[index + 1] & 0x80)) {
          pd_registers[0] = (uint8_t)(index << 4 | (pd_registers[index + 1] & 0x0F));
          pd_registers[1] = 0x48;
        }
      }
    }
    return (int)size;
  }
  if (size == 2 && data[0] == 6 && data[1] == 0x30) ++mode_off_writes;
  if (!i2c_ok) return -1;
  read_register = data[0];
  if (size == 2) {
    if (converter_registers[6] & 0x80u) ++live_writes[read_register];
    converter_registers[read_register] = data[1];
    if ((converter_registers[6] & 0x80u) && read_register <= 2) {
      unsigned ref = converter_registers[0] | converter_registers[1] << 8;
      unsigned current_ma = (converter_registers[2] & 0x7fu) * 50u;
      uint64_t product = (450000u + ref * 5645u) * (uint64_t)current_ma;
      if (product > peak_live_ref_product) peak_live_ref_product = product;
    }
  }
  return (int)size;
}
static int i2c_read_timeout_us(int bus, uint8_t address, uint8_t *data, size_t size,
                               bool restart, unsigned timeout) {
  (void)bus; (void)restart; (void)timeout;
  if (address == 0x08) {
    if (!pd_i2c_ok || read_register + size > sizeof pd_registers) return -1;
    memcpy(data, pd_registers + read_register, size);
    return (int)size;
  }
  if (!i2c_ok) return -1;
  *data = converter_registers[read_register];
  if (corrupt_live_current_readback && read_register == 2 && (converter_registers[6] & 0x80u))
    *data ^= 1;
  return (int)size;
}

static void tud_cdc_write_str(const char *text) {
  size_t used = strlen(cdc_reply);
  snprintf(cdc_reply + used, sizeof cdc_reply - used, "%s", text);
}

/* Unused hardware operations during these scenarios. */
#define gpio_init(pin) ((void)(pin))
#define gpio_set_dir(pin, direction) ((void)(pin), (void)(direction))
#define gpio_set_function(pin, function) ((void)(pin), (void)(function))
#define gpio_pull_up(pin) ((void)(pin))
#define gpio_pull_down(pin) ((void)(pin))
#define gpio_disable_pulls(pin) ((void)(pin))
#define i2c_init(bus, rate) ((void)(bus), (void)(rate))
#define adc_init() ((void)0)
#define adc_gpio_init(pin) ((void)(pin))
#define save_and_disable_interrupts() 0u
#define restore_interrupts(state) ((void)(state))
static void flash_do_cmd(const uint8_t *tx, uint8_t *rx, size_t size) {
  (void)tx;
  const uint8_t id[] = {0, 0xEF, 0x40, 0x18};
  memcpy(rx, id, size);
}
static bool flash_safe_execute_core_init(void) { return true; }
static int flash_safe_execute(void (*callback)(void *), void *context, uint32_t timeout_ms) {
  if (!flash_lockout_available) { now_ms += timeout_ms; return -1; }
  callback(context);
  return 0;
}
static void flash_range_erase(uint32_t offset, size_t size) {
  ++flash_erases;
  now_ms += flash_erase_ms;
  memset(FLASH_VIEW(offset), 0xFF, size);
}
static void flash_range_program(uint32_t offset, const uint8_t *data, size_t size) {
  ++flash_programs;
  uint8_t *page = FLASH_VIEW(offset);
  for (size_t i = 0; i < size && i < flash_program_bytes; ++i) page[i] &= data[i];
}
#define watchdog_update() ((void)(watchdog_core_mask |= 1u << test_core))
#define watchdog_enable_caused_reboot() false
#define watchdog_enable(delay, debug) ((void)(delay), (void)(debug))
#define watchdog_disable() ((void)0)
static void tight_loop_contents(void) { if (on_idle) on_idle(); }
#define reset_usb_boot(mask, disable) ((void)(mask), (void)(disable))
#define tusb_init(port, init) ((void)(port), (void)(init), true)
#define tud_disconnect() ((void)0)
#define tud_connect() ((void)0)
#define tud_task() ((void)(usb_core_mask |= 1u << test_core))
#define tud_cdc_connected() false
#define tud_cdc_write_available() 0u
#define tud_cdc_available() 0u
#define tud_cdc_read(data, size) memset(data, 0, size)
#define tud_cdc_write_flush() ((void)0)
