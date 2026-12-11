#include "pico/stdlib.h"
#include "pico/bootrom.h"
#include "pico/flash.h"
#include "pico/multicore.h"
#include "hardware/adc.h"
#include "hardware/i2c.h"
#include "hardware/flash.h"
#include "hardware/watchdog.h"
#include "hardware/structs/adc.h"
#include "hardware/structs/watchdog.h"
#include "hardware/sync.h"
#include "tusb.h"
#include "command.h"
#include "pd_user.h"
#include "profile.h"
#include "session.h"
#include "usb_identity.h"
#include "temperature.h"
#include "thermal_control.h"
#include "tusb_config.h"
#include <stdatomic.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>

#define FAULT_TAG 0x53414600u
#define FAULT_TAG_MASK 0xFFFFFF00u
/* ROM USB uses scratch 0/1; SDK/ROM reboot uses 4–7. */
#define FAULT_SCRATCH_INDEX 2u
#define LEGACY_STOP_SCRATCH_INDEX 3u
#define LEGACY_STOP_TAG 0x53544F50u
#define INTERLOCK_OPEN_US 5000u
#define FAN_WINDOW_MS 500u
#define FAN_READY_WINDOWS 4u
#define FAN_PULSES_PER_REV 2u
#define FAN_MIN_PHASE_US 1500u
#define FAN_ANY_MIN_PHASE_US 100u
#define FAN_ANY_TIMEOUT_US 1000000u
#define OUTPUT_SETTLE_MS 250u
#define OUTPUT_BAD_MS 250u
#define OUTPUT_GOOD_RESET_MS 2000u
#define READBACK_SETTLE_MS 15u
#define PILOT_STEP_MS 100u
#define RESPONSE_HISTORY_MS 60000u
#define LIMIT_WINDOW_SAMPLES 4u
#define I2C_TIMEOUT_US 10000u
#define MODE_OFF_TIMEOUT_US 1000u
#define CORE0_STALL_MS 2000u
#define FLASH_LOCKOUT_MS 25u
#define PROFILE_OFFSET (PD_PROFILE_ADDRESS - XIP_BASE)
#define SAFETY_OFFSET (PROFILE_OFFSET - 2 * FLASH_SECTOR_SIZE)
#ifndef FLASH_VIEW
#define FLASH_VIEW(offset) ((const uint8_t *)(XIP_BASE + (offset)))
#endif
_Static_assert(PICO_FLASH_SIZE_BYTES == 16u * 1024u * 1024u, "W25Q128JVSIQ is 16 MiB");
_Static_assert(PROFILE_OFFSET + FLASH_SECTOR_SIZE == PICO_FLASH_SIZE_BYTES, "Profile reserves the final sector");
_Static_assert(sizeof(pd_profile) <= FLASH_PAGE_SIZE, "Profile fits one flash page");

/* Keep retained fault codes stable across firmware updates. */
typedef enum {
  FAULT_NONE = 0, FAULT_ADC = 1, FAULT_PD = 2, FAULT_SETTINGS = 3, FAULT_BUS = 4,
  FAULT_LOAD = 5, FAULT_LIMIT = 6, FAULT_SAVE = 7, FAULT_OVERTEMP = 8,
  FAULT_HOT_SENSOR = 9, FAULT_RESET = 10, FAULT_COLD_SENSOR = 11,
  FAULT_COLD_OVERTEMP = 12, FAULT_POLARITY_OR_PROBE_SWAP = 13,
  FAULT_PROBE_DETACHED = 14, FAULT_FAN = 15, FAULT_STOP = 16,
  FAULT_INTERLOCK = 17, FAULT_COLD_FLOOR = 18,
  FAULT_RETIRED_TEC_PATH = 19, FAULT_DRIVER_EN = 20, FAULT_OUTPUT_LOST = 21, FAULT_OUTPUT_PRESENT = 22,
  FAULT_INTERLOCK_SELFTEST = 23, FAULT_INPUT_EFUSE = 24,
  JOURNAL_AUTOSTART = 25, /* A saved profile was explicitly armed for cold boot. */
  FAULT_CORE0_STALL = 26
} fault_code;
static const char *const fault_names[] = {
  [FAULT_NONE] = "NONE", [FAULT_ADC] = "ADC", [FAULT_PD] = "PD",
  [FAULT_SETTINGS] = "SETTINGS", [FAULT_BUS] = "BUS", [FAULT_LOAD] = "LOAD",
  [FAULT_LIMIT] = "LIMIT", [FAULT_SAVE] = "SAVE", [FAULT_OVERTEMP] = "OVERTEMP",
  [FAULT_HOT_SENSOR] = "HOT_SENSOR", [FAULT_RESET] = "RESET_OR_PROTECTION",
  [FAULT_COLD_SENSOR] = "COLD_SENSOR", [FAULT_COLD_OVERTEMP] = "COLD_OVERTEMP",
  [FAULT_POLARITY_OR_PROBE_SWAP] = "POLARITY_OR_PROBE_SWAP",
  [FAULT_PROBE_DETACHED] = "PROBE_DETACHED", [FAULT_FAN] = "FAN_FAULT",
  [FAULT_STOP] = "STOP", [FAULT_INTERLOCK] = "INTERLOCK_OPEN", [FAULT_COLD_FLOOR] = "COLD_FLOOR",
  [FAULT_RETIRED_TEC_PATH] = "RESET_OR_PROTECTION", [FAULT_DRIVER_EN] = "DRIVER_EN_SENSE",
  [FAULT_OUTPUT_LOST] = "OUTPUT_LOST", [FAULT_OUTPUT_PRESENT] = "OUTPUT_PRESENT",
  [FAULT_INTERLOCK_SELFTEST] = "INTERLOCK_SELFTEST", [FAULT_INPUT_EFUSE] = "INPUT_EFUSE",
  [FAULT_CORE0_STALL] = "CORE0_STALL"
};

typedef struct {
  uint64_t energy_mj;
  uint32_t at, powered_ms, power_mw;
  int16_t hot, cold;
} thermal_point;

static struct {
  thermal_point anchor, pilot_low, hot_peak, history[64];
  uint64_t energy_mj;
  uint32_t powered_ms, checked_at, hot_sampled_at, cold_sampled_at, pilot_adjusted_at, verified_at;
  uint16_t load_mohm;
  unsigned next, count;
  bool started, verified, anchor_sampled;
} response;

static volatile uint32_t tach_pulses, tach_raw_edges, tach_fall_us, tach_rise_us, tach_gaps, tach_pulse_us;
static volatile bool tach_has_fall, tach_has_rise, tach_valid_fall, tach_has_pulse;
static volatile uint32_t tach_min_period_us, tach_max_period_us, tach_min_phase_us;
static volatile uint32_t interlock_edge_us, interlock_edge;
static uint32_t driver_interlock_edge;
static volatile bool interlock_high, interlock_tripped;
static bool interlock_reported;
static struct {
  uint32_t sampled_at, sampled_pulses, sampled_raw_edges, sampled_gaps;
  unsigned good_windows;
  bool sampling;
} fan;
static pd_settings settings, saved_settings, output_settings;
static pd_session session;
static pd_temperature hot_sensor, cold_sensor;
static pd_thermal_control thermal;
static bool active, running, constant_current, measurement_ok, saved_valid, flash_valid;
static uint16_t measured_mv, measured_ma, input_mv, program_mv, programmed_ma, programmed_ref;
static uint16_t settling_ref;
static uint32_t ref_changed_at;
static uint32_t thermal_sampled_at;
static uint32_t permission_changed_at, output_changed_at, output_checked_at, output_bad_ms, output_last_bad_at;
static bool permission, pd_qualified, input_fault_seen;
static uint32_t limit_mv_sum, limit_ma_sum;
static uint8_t limit_samples, excessive_windows;
static fault_code fault;
static uint32_t boot_deadline;
static bool boot_pending, boot_autostart;
static _Atomic uint32_t program_present, core0_heartbeat;
enum { MAILBOX_IDLE, MAILBOX_REQUEST, MAILBOX_RESPONSE };
/* One caller (core0) and one handler (core1). Release/acquire on state
 * transfers ownership of the payload without a lock either core can strand. */
static struct {
  _Atomic uint32_t state;
  pd_command request;
  bool read_telemetry;
  const char *reply;
  pd_user_status telemetry;
} mailbox;
static char reply_text[CFG_TUD_CDC_TX_BUFSIZE - 2]; /* Leave room for CRLF. */
static uint32_t milliseconds(void) { return (uint32_t)to_ms_since_boot(get_absolute_time()); }
uint32_t tusb_time_millis_api(void) { return milliseconds(); }
static void output_transition(void) {
  output_changed_at = output_checked_at = output_last_bad_at = milliseconds();
  output_bad_ms = 0;
}
static void set_permission(bool commanded) {
  if (permission != commanded) permission_changed_at = milliseconds();
  permission = commanded;
  gpio_put(PD_PERMISSION_PIN, commanded);
}
static void disable_output(void) {
  if (permission || running) output_transition();
  set_permission(false);
  gpio_put(PD_RUN_LED_PIN, false);
  running = constant_current = false;
}
static void kill(void) {
  disable_output();
  active = false;
}
/* The latest valid record is in one of two sectors. Erase only the other
 * sector, so even a reset during rollover leaves a restart inhibit. The
 * complements reject partial page programs and partial erases. */
typedef struct { uint32_t sequence, code, inverse_sequence, inverse_code; } safety_record;
static struct {
  safety_record record;
  uint32_t offset;
  bool used;
} journal;
static bool erased_page(uint32_t offset) {
  const uint8_t *page = FLASH_VIEW(offset);
  for (unsigned i = 0; i < FLASH_PAGE_SIZE; ++i)
    if (page[i] != 0xFF) return false;
  return true;
}
static void scan_journal(void) {
  memset(&journal, 0, sizeof journal);
  journal.offset = SAFETY_OFFSET;
  for (uint32_t offset = SAFETY_OFFSET; offset < PROFILE_OFFSET; offset += FLASH_PAGE_SIZE) {
    if (erased_page(offset)) continue;
    journal.used = true;
    safety_record record;
    memcpy(&record, FLASH_VIEW(offset), sizeof record);
    if (record.sequence > journal.record.sequence && record.inverse_sequence == ~record.sequence &&
        (record.code == JOURNAL_AUTOSTART || (record.code > FAULT_NONE && record.code < count_of(fault_names))) &&
        record.inverse_code == ~record.code) {
      journal.record = record;
      journal.offset = offset;
    }
  }
}
/* Call with interrupts masked so a window never spans an IRQ blackout. */
static void restart_tach_window(void) {
  tach_has_fall = tach_valid_fall = tach_has_pulse = false;
  tach_has_rise = gpio_get(PD_FAN_TACH_PIN);
  tach_rise_us = time_us_32();
  fan.sampled_at = milliseconds();
  fan.sampled_pulses = tach_pulses;
  fan.sampled_raw_edges = tach_raw_edges;
  fan.sampled_gaps = tach_gaps;
}
typedef struct {
  uint32_t offset;
  const uint8_t *page;
  bool erase;
} flash_write;
static void program_flash(void *context) {
  const flash_write *write = context;
  if (write->erase) flash_range_erase(write->offset, FLASH_SECTOR_SIZE);
  flash_range_program(write->offset, write->page, FLASH_PAGE_SIZE);
}
static bool write_flash_page(uint32_t offset, const void *record, size_t size, bool erase) {
  uint8_t page[FLASH_PAGE_SIZE];
  memset(page, 0xFF, sizeof page);
  memcpy(page, record, size);
  flash_write write = {.offset = offset, .page = page, .erase = erase};
  watchdog_update();
  int result = flash_safe_execute(program_flash, &write, FLASH_LOCKOUT_MS);
  /* Keep prior fan qualification only until the first complete window. */
  uint32_t interrupts = save_and_disable_interrupts();
  restart_tach_window();
  restore_interrupts(interrupts);
  watchdog_update();
  return result == 0 && memcmp(page, FLASH_VIEW(offset), sizeof page) == 0;
}
static bool retain_fault(fault_code reason) {
  if (!flash_valid) return false;
  if (journal.record.code == (uint32_t)reason) return true;
  uint32_t offset = journal.offset;
  uint32_t end = offset - offset % FLASH_SECTOR_SIZE + FLASH_SECTOR_SIZE;
  while (offset < end && !erased_page(offset)) offset += FLASH_PAGE_SIZE;
  bool rotate = offset == end;
  if (rotate) offset = end == PROFILE_OFFSET ? SAFETY_OFFSET : end;
  uint32_t sequence = journal.record.sequence + 1;
  safety_record record = {sequence, (uint32_t)reason, ~sequence, ~(uint32_t)reason};
  if (!write_flash_page(offset, &record, sizeof record, rotate)) return false;
  journal.record = record;
  journal.offset = offset;
  journal.used = true;
  return true;
}
static void fail(fault_code reason, bool protective) {
  bool was_permitted = permission;
  kill();
  if (protective) watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | reason;
  if (was_permitted) {
    const uint8_t off[] = {TPS_MODE_REG, TPS_MODE_OFF};
    /* EN is already clamped. The converter may no longer answer. */
    (void)i2c_write_timeout_us(i2c0, TPS_ADDRESS, off, sizeof off, false, MODE_OFF_TIMEOUT_US);
  }
  if (protective && !retain_fault(reason) && reason != FAULT_CORE0_STALL) reason = FAULT_SAVE;
  if (protective || !session.safety_latched) fault = reason;
  session.safety_latched |= protective;
  gpio_put(PD_FAULT_LED_PIN, true);
}
static fault_code scratch_fault(bool watchdog_reset) {
  uint32_t retained = watchdog_hw->scratch[FAULT_SCRATCH_INDEX];
  if ((retained & FAULT_TAG_MASK) == FAULT_TAG) {
    uint32_t code = retained & ~FAULT_TAG_MASK;
    return code > FAULT_NONE && code < count_of(fault_names) && code != JOURNAL_AUTOSTART ?
           (fault_code)code : FAULT_RESET;
  }
  if (watchdog_hw->scratch[LEGACY_STOP_SCRATCH_INDEX] == LEGACY_STOP_TAG) return FAULT_STOP;
  return watchdog_reset ? FAULT_RESET : FAULT_NONE;
}
static fault_code restore_fault(bool watchdog_reset) {
  if (!flash_valid) return FAULT_SAVE;
  scan_journal();
  fault_code retained = scratch_fault(false);
  if (retained) {
    /* Migrate watchdog scratch records from older firmware. */
    return retain_fault(retained) ? retained : FAULT_SAVE;
  }
  if (journal.record.code == JOURNAL_AUTOSTART && !watchdog_reset) return FAULT_NONE;
  if (journal.record.code && journal.record.code != JOURNAL_AUTOSTART) return (fault_code)journal.record.code;
  if (journal.used || watchdog_reset)
    return retain_fault(FAULT_RESET) ? FAULT_RESET : FAULT_SAVE;
  return FAULT_NONE;
}
static void restore_session(bool watchdog_reset) {
  pd_qualified = input_fault_seen = false;
  fault = restore_fault(watchdog_reset);
  session = (pd_session){.safety_latched = fault != FAULT_NONE};
  boot_autostart = !fault && journal.record.code == JOURNAL_AUTOSTART && saved_valid &&
                   pd_check_enabled(&saved_settings, PD_CHECK_AUTOSTART);
  gpio_put(PD_FAULT_LED_PIN, fault != FAULT_NONE);
}
void isr_hardfault(void) {
  if (get_core_num() == 1) {
    kill();
    watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | scratch_fault(true);
  }
  while (1) tight_loop_contents();
}
static void safety_edge(unsigned pin, uint32_t events) {
  uint32_t now = time_us_32();
  if (pin == PD_INTERLOCK_PIN) {
    /* The hardware opens the path and clamps EN immediately. Remember any
     * qualifying opening even if it closes while the main loop is busy. */
    if (interlock_high && now - interlock_edge_us >= INTERLOCK_OPEN_US) interlock_tripped = true;
    ++interlock_edge;
    interlock_edge_us = now;
    interlock_high = gpio_get(PD_INTERLOCK_PIN);
  } else if (pin == PD_FAN_TACH_PIN) {
    if (events & GPIO_IRQ_EDGE_FALL) {
      uint32_t period = now - tach_fall_us;
      if (tach_has_fall && period > tach_max_period_us) ++tach_gaps;
      tach_valid_fall = tach_has_rise &&
                        (!tach_has_fall || (period >= tach_min_period_us && period <= tach_max_period_us)) &&
                        now - tach_rise_us >= tach_min_phase_us;
      tach_fall_us = now;
      tach_has_fall = true;
      ++tach_raw_edges;
    }
    if (events & GPIO_IRQ_EDGE_RISE) {
      if (tach_valid_fall && now - tach_fall_us >= tach_min_phase_us) {
        ++tach_pulses;
        tach_pulse_us = now;
        tach_has_pulse = true;
      }
      tach_rise_us = now;
      tach_has_rise = true;
      tach_valid_fall = false;
    }
  }
}
static void gpio_init_safe(void) {
  const unsigned outputs[] = {PD_PERMISSION_PIN, PD_RUN_LED_PIN, PD_FAULT_LED_PIN, PD_LOOP_TEST_PIN};
  for (unsigned i = 0; i < count_of(outputs); ++i) {
    gpio_init(outputs[i]); gpio_put(outputs[i], false); gpio_set_dir(outputs[i], GPIO_OUT);
  }
  gpio_init(PD_DRIVER_FAULT_PIN); gpio_set_dir(PD_DRIVER_FAULT_PIN, GPIO_IN); gpio_pull_up(PD_DRIVER_FAULT_PIN);
  gpio_init(PD_PD_FAULT_PIN); gpio_set_dir(PD_PD_FAULT_PIN, GPIO_IN); gpio_disable_pulls(PD_PD_FAULT_PIN);
  gpio_init(PD_FAN_TACH_PIN); gpio_set_dir(PD_FAN_TACH_PIN, GPIO_IN); gpio_disable_pulls(PD_FAN_TACH_PIN);
  gpio_set_irq_enabled_with_callback(PD_FAN_TACH_PIN, GPIO_IRQ_EDGE_FALL | GPIO_IRQ_EDGE_RISE, true, safety_edge);
  gpio_init(PD_INTERLOCK_PIN); gpio_set_dir(PD_INTERLOCK_PIN, GPIO_IN); gpio_disable_pulls(PD_INTERLOCK_PIN);
  interlock_edge_us = time_us_32();
  interlock_high = gpio_get(PD_INTERLOCK_PIN);
  gpio_set_irq_enabled(PD_INTERLOCK_PIN, GPIO_IRQ_EDGE_RISE | GPIO_IRQ_EDGE_FALL, true);
  gpio_init(PD_EFUSE_FLT_PIN);
  gpio_set_dir(PD_EFUSE_FLT_PIN, GPIO_IN);
  gpio_disable_pulls(PD_EFUSE_FLT_PIN); /* Board has an external pull-up. */
  gpio_init(PD_DRIVER_EN_SENSE_PIN);
  gpio_set_dir(PD_DRIVER_EN_SENSE_PIN, GPIO_IN);
  gpio_pull_down(PD_DRIVER_EN_SENSE_PIN);
  i2c_init(i2c0, 100000);
  gpio_set_function(PD_I2C_SDA_PIN, GPIO_FUNC_I2C); gpio_set_function(PD_I2C_SCL_PIN, GPIO_FUNC_I2C);
  gpio_disable_pulls(PD_I2C_SDA_PIN); gpio_disable_pulls(PD_I2C_SCL_PIN); /* Board has external pull-ups. */
  adc_init();
  adc_gpio_init(PD_CURRENT_ADC_PIN); adc_gpio_init(PD_VOLTAGE_ADC_PIN);
  adc_gpio_init(PD_INPUT_ADC_PIN); adc_gpio_init(PD_PROGRAM_ADC_PIN);
}
static void read_flash_id(void *context) {
  const uint8_t tx[] = {0x9F,0,0,0};
  flash_do_cmd(tx, context, sizeof tx);
}
static bool flash_identify(void) {
  uint8_t rx[4];
  return flash_safe_execute(read_flash_id, rx, FLASH_LOCKOUT_MS) == 0 &&
         rx[1] == 0xEF && rx[2] == 0x40 && rx[3] == 0x18;
}
static bool sample(unsigned channel, uint16_t *value) {
  adc_select_input(channel); *value = adc_read();
  return !(adc_hw->cs & ADC_CS_ERR_BITS); /* Inspect each conversion before selecting another. */
}
static bool measure(void) {
  uint16_t current, voltage, input, program;
  if (!sample(0, &current) || !sample(1, &voltage) || !sample(2, &input) || !sample(3, &program)) return false;
  measured_mv = (uint16_t)((uint32_t)voltage * PD_ADC_REFERENCE_MV * 113u / (4095u * 13u));
  measured_ma = (uint16_t)((uint32_t)current * PD_ADC_REFERENCE_MV * 5u / 4095u);
  input_mv = (uint16_t)((uint32_t)input * PD_ADC_REFERENCE_MV * 172u / (4095u * 22u));
  program_mv = (uint16_t)((uint32_t)program * PD_ADC_REFERENCE_MV * 7u / (4095u * 4u));
  if (program_mv >= PD_USB_ATTACH_MV) atomic_store_explicit(&program_present, true, memory_order_relaxed);
  else if (program_mv <= PD_USB_DETACH_MV) atomic_store_explicit(&program_present, false, memory_order_relaxed);
  return true;
}
static bool pd_ready(void) {
  return measurement_ok && (!pd_check_enabled(&settings, PD_CHECK_PD_WINDOW) ||
         (input_mv >= settings.runtime.pd_min_mv && input_mv <= settings.runtime.pd_max_mv)) &&
         (!pd_check_enabled(&settings, PD_CHECK_PD_FAULT) || !gpio_get(PD_PD_FAULT_PIN));
}
static void configure_fan(void) {
  const pd_setup_limits *limits = &settings.limits;
  bool required = limits->fan_mode == PD_FAN_REQUIRED;
  /* A two-pulse tach period is 30,000,000 / RPM us. Allow approximately
   * 5% period margin and retain the existing timings for the default window. */
  uint32_t min_period = required ? 28600000u / limits->fan_max_rpm : 0u;
  uint32_t max_period = required ? 31500000u / limits->fan_min_rpm : FAN_ANY_TIMEOUT_US;
  uint32_t min_phase = required ? min_period / 4u : FAN_ANY_MIN_PHASE_US;
  uint32_t interrupts = save_and_disable_interrupts();
  tach_min_period_us = min_period;
  tach_max_period_us = max_period;
  tach_min_phase_us = min_phase < FAN_MIN_PHASE_US ? min_phase : FAN_MIN_PHASE_US;
  fan.good_windows = 0;
  fan.sampling = false;
  restart_tach_window();
  restore_interrupts(interrupts);
}
static bool fan_ready(void) {
  return settings.limits.fan_mode == PD_FAN_OFF || fan.good_windows >= FAN_READY_WINDOWS;
}
static void update_fan(uint32_t now, bool qualified) {
  const pd_setup_limits *limits = &settings.limits;
  if (limits->fan_mode == PD_FAN_OFF) return;
  bool required = limits->fan_mode == PD_FAN_REQUIRED;
  uint32_t interrupts = save_and_disable_interrupts();
  uint32_t pulses = tach_pulses, raw_edges = tach_raw_edges, gaps = tach_gaps;
  uint32_t now_us = time_us_32();
  bool pulse_seen = tach_has_pulse;
  bool recent = required ? tach_has_fall && now_us - tach_fall_us <= tach_max_period_us :
                          pulse_seen && now_us - tach_pulse_us <= FAN_ANY_TIMEOUT_US;
  restore_interrupts(interrupts);
  if (!qualified || !fan.sampling) {
    fan.sampling = qualified;
    fan.good_windows = 0;
  } else {
    uint32_t elapsed = now - fan.sampled_at;
    if (elapsed < FAN_WINDOW_MS) return;
    /* A flash blackout restarts tach measurement. A qualified ANY fan
     * gets its full pulse timeout to produce the next edge pair. */
    if (!required && !pulse_seen && fan_ready() && elapsed < FAN_ANY_TIMEOUT_US / 1000u) return;
    /* Allow one edge of quantization after period and pulse-width validation. */
    uint32_t min_pulses = (uint64_t)limits->fan_min_rpm * FAN_PULSES_PER_REV * elapsed / 60000u;
    uint32_t max_pulses = ((uint64_t)limits->fan_max_rpm * FAN_PULSES_PER_REV * elapsed + 59999u) / 60000u;
    if (!recent || (required && (gaps != fan.sampled_gaps || pulses - fan.sampled_pulses + 1u < min_pulses ||
                                 raw_edges - fan.sampled_raw_edges > max_pulses)))
      fan.good_windows = 0;
    else if (!fan_ready()) ++fan.good_windows;
  }
  fan.sampled_at = now;
  fan.sampled_pulses = pulses;
  fan.sampled_raw_edges = raw_edges;
  fan.sampled_gaps = gaps;
}
static bool interlock_open(void) { return gpio_get(PD_INTERLOCK_PIN); }
static bool stopped(void) {
  return interlock_open() || fault == FAULT_STOP || fault == FAULT_INTERLOCK || fault == FAULT_INTERLOCK_SELFTEST;
}
static bool check_interlock(void) {
  uint32_t interrupts = save_and_disable_interrupts();
  bool open = interlock_open();
  bool tripped = interlock_tripped ||
                 (open && interlock_high && time_us_32() - interlock_edge_us >= INTERLOCK_OPEN_US);
  interlock_tripped = false;
  restore_interrupts(interrupts);
  if (tripped && !interlock_reported && fault != FAULT_INTERLOCK && fault != FAULT_INTERLOCK_SELFTEST)
    fail(FAULT_INTERLOCK, true);
  interlock_reported = open && tripped;
  return open || tripped;
}
static bool release_permission(void) {
  uint32_t interrupts = save_and_disable_interrupts();
  bool closed = !interlock_open() && !interlock_tripped;
  if (closed) {
    driver_interlock_edge = interlock_edge;
    set_permission(true);
  }
  restore_interrupts(interrupts);
  return closed;
}
static fault_code readback_fault(bool commanded) {
  return gpio_get(PD_DRIVER_EN_SENSE_PIN) == commanded ? FAULT_NONE : FAULT_DRIVER_EN;
}
static bool driver_read(uint8_t reg, uint8_t *value) {
  return i2c_write_timeout_us(i2c0, TPS_ADDRESS, &reg, 1, true, I2C_TIMEOUT_US) == 1 &&
         i2c_read_timeout_us(i2c0, TPS_ADDRESS, value, 1, false, I2C_TIMEOUT_US) == 1;
}
static bool driver_write_verified(uint8_t reg, uint8_t value) {
  uint8_t data[] = {reg,value}, observed;
  return i2c_write_timeout_us(i2c0, TPS_ADDRESS, data, sizeof data, false, I2C_TIMEOUT_US) == sizeof data &&
         driver_read(reg, &observed) && observed == value;
}
static bool program_current(uint16_t ma) {
  /* TPS55289 §7.6.2: update the target and enable bit together. */
  if (!driver_write_verified(TPS_IOUT_LIMIT, pd_current_code(ma))) return false;
  programmed_ma = ma;
  return true;
}
static bool program_reference(uint16_t ref) {
  uint8_t low = (uint8_t)ref, high = (uint8_t)(ref >> 8);
  /* TPS55289 §7.6.1 orders 00h then 01h. When crossing downward
   * with a larger LSB, stage the lower MSB using the old LSB so no
   * intermediate register value can exceed both endpoints. */
  if (running && high < programmed_ref >> 8 && low > (uint8_t)programmed_ref &&
      (!driver_write_verified(0, (uint8_t)programmed_ref) || !driver_write_verified(1, high))) return false;
  if (!driver_write_verified(0, low) || !driver_write_verified(1, high)) return false;
  if (running && programmed_ref > settling_ref) settling_ref = programmed_ref;
  programmed_ref = ref;
  ref_changed_at = milliseconds();
  return true;
}
static bool apply_drive(pd_drive drive, uint32_t now) {
  uint16_t ref = pd_reference_code(drive.mv);
  /* Keep the prior higher voltage in the current budget while the output
   * slews down. Check the terminal (plus the shunt drop) before releasing it. */
  if (now - ref_changed_at >= READBACK_SETTLE_MS &&
      measured_mv + measured_ma / 100u <= pd_reference_mv(programmed_ref) + 100u)
    settling_ref = 0;
  uint16_t ceiling_ref = ref > programmed_ref ? ref : programmed_ref;
  if (settling_ref > ceiling_ref) ceiling_ref = settling_ref;
  uint16_t safe_ma = pd_input_current_limit(&output_settings, input_mv, pd_reference_mv(ceiling_ref));

  /* Remove current before raising REF and lower REF before adding current. */
  uint16_t ma = drive.ma < safe_ma ? drive.ma : safe_ma;
  if (ma < programmed_ma && !program_current(ma)) return false;
  if (ref != programmed_ref && !program_reference(ref)) return false;
  return ma <= programmed_ma || program_current(ma);
}
static bool enable_output(bool enable) {
  if (!driver_write_verified(TPS_MODE_REG, enable ? TPS_MODE_ON : TPS_MODE_OFF)) return false;
  running = enable;
  output_transition();
  constant_current = false;
  limit_samples = excessive_windows = 0;
  limit_mv_sum = limit_ma_sum = 0;
  gpio_put(PD_RUN_LED_PIN, enable);
  return true;
}
static fault_code temperature_fault(uint32_t now, const pd_settings *profile) {
  const pd_setup_limits *limits = &profile->limits;
  bool hot_fresh = pd_temp_fresh(&hot_sensor, now);
  bool cold_fresh = pd_temp_fresh(&cold_sensor, now);
  if (hot_fresh && pd_check_enabled(profile, PD_CHECK_HOT_CUTOFF) &&
      hot_sensor.sixteenths_c * 100 > limits->hot_cutoff_cc * 16) return FAULT_OVERTEMP;
  if (cold_fresh && pd_check_enabled(profile, PD_CHECK_COLD_CUTOFF) &&
      cold_sensor.sixteenths_c * 100 > limits->cold_cutoff_cc * 16) return FAULT_COLD_OVERTEMP;
  bool probes_required = pd_check_enabled(profile, PD_CHECK_PROBES);
  if (!hot_fresh && probes_required) return FAULT_HOT_SENSOR;
  if (!cold_fresh && (probes_required || profile->mode == PD_MODE_TEMP)) return FAULT_COLD_SENSOR;
  if (cold_fresh && profile->mode == PD_MODE_FIXED && pd_check_enabled(profile, PD_CHECK_COLD_FLOOR) &&
      cold_sensor.sixteenths_c * 100 < limits->cold_floor_cc * 16) return FAULT_COLD_FLOOR;
  return FAULT_NONE;
}
static void configure_probes(void) {
  hot_sensor.max_age_ms = cold_sensor.max_age_ms = settings.runtime.probe_age_ms;
  hot_sensor.failure_limit = cold_sensor.failure_limit = (uint8_t)settings.runtime.probe_failures;
}
static bool waiting_for_probe(fault_code reason) {
  const pd_temperature *sensor;
  if (reason == FAULT_HOT_SENSOR) sensor = &hot_sensor;
  else if (reason == FAULT_COLD_SENSOR) sensor = &cold_sensor;
  else return false;
  return !sensor->failure_limit || sensor->failures < sensor->failure_limit;
}
static uint16_t available_current(void) {
  uint16_t budget = pd_input_current_limit(&output_settings, input_mv, output_settings.voltage_mv);
  return budget < output_settings.current_ma ? budget : output_settings.current_ma;
}
static uint16_t pilot_voltage(void) {
  /* At the current-control floor, use REF to fit a small pilot budget. */
  uint16_t floor_ma = pd_temp_drive_floor(&output_settings);
  if (!floor_ma) return output_settings.voltage_mv;
  uint32_t cap_mv = output_settings.limits.pilot_mw * 1000u / floor_ma;
  if (cap_mv < PD_MIN_REF_MV) return PD_MIN_REF_MV;
  return cap_mv < output_settings.voltage_mv ? (uint16_t)cap_mv : output_settings.voltage_mv;
}
static uint16_t pilot_start_current(uint16_t mv) {
  const pd_setup_limits *limits = &output_settings.limits;
  uint32_t limit = limits->pilot_mw * 1000u / mv / 50u * 50u;
  if (limit > limits->pilot_ma) limit = limits->pilot_ma;
  if (limit > output_settings.runtime.pilot_start_ma) limit = output_settings.runtime.pilot_start_ma;
  uint16_t available = available_current();
  return available < limit ? available : limit;
}
static uint16_t pilot_current(uint16_t available, uint32_t now) {
  const pd_setup_limits *limits = &output_settings.limits;
  uint16_t limit = available < limits->pilot_ma ? available : limits->pilot_ma;
  if (programmed_ma > limit) return limit;
  uint32_t power_uw = (uint32_t)measured_mv * measured_ma;
  if (power_uw > limits->pilot_mw * 1000u) {
    unsigned ma = limits->pilot_mw * 1000u / measured_mv / 50u * 50u;
    if (!programmed_ma) return 0;
    if (ma >= programmed_ma) ma = programmed_ma - 50u;
    uint16_t floor_ma = pd_temp_drive_floor(&output_settings);
    if (floor_ma > programmed_ma) floor_ma = programmed_ma;
    return ma < floor_ma ? floor_ma : (uint16_t)ma;
  }
  uint16_t next = programmed_ma + 50u;
  if (next > limit || now - output_changed_at < OUTPUT_SETTLE_MS ||
      now - response.pilot_adjusted_at < PILOT_STEP_MS || measured_mv < 100u ||
      !measured_ma || measured_ma < programmed_ma * 9u / 10u) return programmed_ma;
  /* Allow for rising loaded voltage in CC, and leave margin for ADC error. */
  uint32_t next_mv = (uint32_t)measured_mv * next / measured_ma;
  uint16_t ceiling_mv = pilot_voltage();
  if (next_mv > ceiling_mv) next_mv = ceiling_mv;
  return limits->pilot_mw > 500u && next_mv * next <= (limits->pilot_mw - 500u) * 1000u ? next : programmed_ma;
}
static bool output_present(void) {
  if (!pd_check_enabled(&settings, PD_CHECK_OUTPUT_PRESENT)) return false;
  unsigned off_mv = 600u; /* ADC zero error and residual voltage. */
  uint32_t now = milliseconds();
  if (pd_temp_fresh(&hot_sensor, now) && pd_temp_fresh(&cold_sensor, now)) {
    /* The unpowered TEC can generate voltage from its temperature gradient.
     * Allow up to 80 mV/K with the intended single-stage module. */
    int delta = hot_sensor.sixteenths_c - cold_sensor.sixteenths_c;
    off_mv += (unsigned)(delta < 0 ? -delta : delta) * 5u;
  }
  return measured_mv > off_mv || measured_ma > 150u;
}
static bool check_input_fault(bool qualified) {
  if (!pd_check_enabled(&settings, PD_CHECK_INPUT_EFUSE) || gpio_get(PD_EFUSE_FLT_PIN)) {
    input_fault_seen = false;
    return false;
  }
  if (!qualified) return false;
  if (!input_fault_seen) fail(FAULT_INPUT_EFUSE, true);
  input_fault_seen = true;
  return true;
}
static bool test_interlock(void) {
  /* Exercise the hardware clamp with EN asserted and OE verified off. */
  if (!release_permission()) return false;
  sleep_ms(READBACK_SETTLE_MS);
  if (check_input_fault(true)) return false;
  if (check_interlock()) { disable_output(); return false; }
  if (readback_fault(true) != FAULT_NONE) { fail(FAULT_DRIVER_EN, true); return false; }
  if (!driver_write_verified(TPS_MODE_REG, TPS_MODE_OFF)) { fail(FAULT_BUS, true); return false; }

  gpio_put(PD_LOOP_TEST_PIN, true);
  sleep_ms(READBACK_SETTLE_MS);
  bool opened = interlock_open() && !gpio_get(PD_DRIVER_EN_SENSE_PIN);
  disable_output();
  gpio_put(PD_LOOP_TEST_PIN, false);
  sleep_ms(READBACK_SETTLE_MS);
  uint32_t interrupts = save_and_disable_interrupts();
  bool closed = !interlock_open();
  /* Consume the deliberate opening before returning to normal supervision. */
  interlock_tripped = false;
  restore_interrupts(interrupts);
  if (!opened || !closed) { fail(FAULT_INTERLOCK_SELFTEST, true); return false; }
  return true;
}
static bool start_drive(pd_drive drive) {
  if (check_interlock()) return false;
  fault_code reason = readback_fault(false);
  if (reason != FAULT_NONE) { fail(reason, true); return false; }
  if (output_present()) {
    if (milliseconds() - output_changed_at >= OUTPUT_SETTLE_MS) fail(FAULT_OUTPUT_PRESENT, true);
    return false;
  }
  if (!release_permission()) return false;
  sleep_ms(READBACK_SETTLE_MS);
  if (check_interlock()) goto aborted;
  if (interlock_edge != driver_interlock_edge) { fail(FAULT_INTERLOCK, true); return false; }
  reason = readback_fault(true);
  if (reason != FAULT_NONE) { fail(reason, true); return false; }

  if (!driver_write_verified(TPS_MODE_REG, TPS_MODE_OFF) || !driver_write_verified(4, TPS_INTERNAL_FB) ||
      !program_reference(pd_reference_code(drive.mv)) || !program_current(drive.ma) || !driver_write_verified(3, 0x00) ||
      !driver_write_verified(5, TPS_CDC_FAULTS)) { fail(FAULT_BUS, true); return false; }

  uint8_t status;
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC, true); return false; }
  if (check_input_fault(true)) return false;
  if (!pd_ready()) { fail(FAULT_PD, true); return false; }
  if (output_present()) { fail(FAULT_OUTPUT_PRESENT, true); return false; }
  if (pd_check_enabled(&output_settings, PD_CHECK_DRIVER_FAULT)) {
    if (!driver_read(7, &status)) { fail(FAULT_BUS, true); return false; }
    if (status & TPS_FATAL_STATUS) { fail(FAULT_LOAD, true); return false; }
  }
  if (check_interlock()) goto aborted;
  if (interlock_edge != driver_interlock_edge) { fail(FAULT_INTERLOCK, true); return false; }
  reason = readback_fault(true);
  if (reason != FAULT_NONE) { fail(reason, true); return false; }
  /* The input can droop while permissions and registers come up. */
  uint16_t available = pd_input_current_limit(&output_settings, input_mv, drive.mv);
  if (drive.ma > available && !program_current(available)) { fail(FAULT_BUS, true); return false; }
  settling_ref = 0;
  if (!enable_output(true)) {
    fail(interlock_edge != driver_interlock_edge ? FAULT_INTERLOCK : FAULT_BUS, true); return false;
  }
  if (interlock_edge != driver_interlock_edge || interlock_open()) {
    fail(FAULT_INTERLOCK, true);
    return false;
  }
  return true;
aborted:
  disable_output();
  return false;
}
static bool start_monitored_drive(pd_drive drive) {
  uint32_t now = milliseconds();
  thermal_point initial = {.hot = hot_sensor.sixteenths_c, .cold = cold_sensor.sixteenths_c};
  bool fresh_pair = pd_temp_fresh(&hot_sensor, now) && pd_temp_fresh(&cold_sensor, now);
  if (!start_drive(drive)) return false;
  initial.at = response.checked_at = response.pilot_adjusted_at = milliseconds();
  response.anchor = response.pilot_low = initial;
  response.hot_sampled_at = hot_sensor.sampled_at;
  response.cold_sampled_at = cold_sensor.sampled_at;
  response.energy_mj = response.powered_ms = 0;
  response.started = true;
  response.anchor_sampled = fresh_pair;
  return true;
}
static bool start_pilot(void) {
  uint16_t mv = pilot_voltage();
  return start_monitored_drive((pd_drive){mv, pilot_start_current(mv)});
}
static bool stop_drive(void) {
  bool verified = !running || enable_output(false);
  disable_output();
  if (!verified) fail(FAULT_BUS, true);
  return verified;
}
static bool cooling_needed(void) {
  return cold_sensor.sixteenths_c * 100 > output_settings.target_centi_c * 16;
}
static bool core0_stalled(void) {
  uint32_t last = atomic_load_explicit(&core0_heartbeat, memory_order_relaxed);
  return pd_check_enabled(&settings, PD_CHECK_CORE0_STALL) && milliseconds() - last >= CORE0_STALL_MS;
}
static void start_output(void) {
  if (core0_stalled() || check_interlock()) return;
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC, true); return; }
  fault_code reason = readback_fault(false);
  if (reason != FAULT_NONE) { fail(reason, true); return; }
  if (output_present()) {
    if (milliseconds() - output_changed_at >= OUTPUT_SETTLE_MS) fail(FAULT_OUTPUT_PRESENT, true);
    return;
  }
  if (!pd_ready()) { fail(FAULT_PD, false); return; }
  if (!pd_valid(&settings)) { fail(FAULT_SETTINGS, true); return; }
  reason = temperature_fault(milliseconds(), &settings);
  if (reason != FAULT_NONE) { fail(reason, !waiting_for_probe(reason)); return; }
  if (!pd_qualified || !fan_ready() || check_input_fault(true)) return;

  output_settings = settings;
  bool temp_mode = settings.mode == PD_MODE_TEMP;
  if (temp_mode && saved_valid) {
    if (output_settings.voltage_mv > saved_settings.voltage_mv) output_settings.voltage_mv = saved_settings.voltage_mv;
    if (output_settings.current_ma > saved_settings.current_ma) output_settings.current_ma = saved_settings.current_ma;
  }
  /* Record the restart policy before the first possible EN assertion. */
  bool autostart = saved_valid && pd_check_enabled(&saved_settings, PD_CHECK_AUTOSTART) &&
                   pd_check_enabled(&settings, PD_CHECK_AUTOSTART);
  bool already_armed = autostart && journal.record.code == JOURNAL_AUTOSTART;
  if (!already_armed && !retain_fault(FAULT_RESET)) { fail(FAULT_SAVE, true); return; }
  reason = temperature_fault(milliseconds(), &settings);
  if (reason != FAULT_NONE) { fail(reason, !waiting_for_probe(reason)); return; }
  if ((pd_check_enabled(&settings, PD_CHECK_INTERLOCK_TEST) && !test_interlock()) || check_input_fault(true)) return;
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC, true); return; }
  if (!pd_ready()) { fail(FAULT_PD, false); return; }
  if (autostart && !already_armed && !retain_fault(JOURNAL_AUTOSTART)) { fail(FAULT_SAVE, true); return; }
  if (core0_stalled()) { fail(FAULT_CORE0_STALL, true); return; }
  memset(&response, 0, sizeof response);
  if (pd_check_enabled(&settings, PD_CHECK_PILOT)) {
    if ((!temp_mode || cooling_needed()) && !start_pilot()) return;
  } else if (!temp_mode && !start_monitored_drive((pd_drive){output_settings.voltage_mv, available_current()})) {
    return;
  }
  pd_thermal_reset(&thermal, milliseconds());
  thermal_sampled_at = cold_sensor.sampled_at;
  active = true; fault = FAULT_NONE;
  session.safety_latched = false;
  watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = 0;
  watchdog_hw->scratch[LEGACY_STOP_SCRATCH_INDEX] = 0;
  gpio_put(PD_FAULT_LED_PIN, false);
}
static bool stop_output(void) {
  if (!stop_drive()) return false;
  kill();
  if (!session.safety_latched) fail(FAULT_STOP, true);
  return fault != FAULT_SAVE;
}
static void check_limits(void) {
  limit_mv_sum += measured_mv;
  limit_ma_sum += measured_ma;
  if (++limit_samples < LIMIT_WINDOW_SAMPLES) return;
  /* Compare each window's mean against the limit without rounding. */
  unsigned current_margin = programmed_ma / 10u;
  if (current_margin < 175u) current_margin = 175u;
  bool excessive = limit_mv_sum > LIMIT_WINDOW_SAMPLES * (pd_reference_mv(programmed_ref) + 600u) ||
                   limit_ma_sum > LIMIT_WINDOW_SAMPLES * (programmed_ma + current_margin);
  limit_samples = 0;
  limit_mv_sum = limit_ma_sum = 0;
  excessive_windows = excessive ? excessive_windows + 1 : 0;
  if (excessive_windows >= 2) fail(FAULT_LIMIT, true);
}
static void regulate_drive(uint32_t now) {
  pd_drive drive = {output_settings.voltage_mv, output_settings.current_ma};
  drive = pd_budget_drive(&output_settings, input_mv, drive, response.load_mohm);
  if (output_settings.mode == PD_MODE_TEMP) {
    if (cold_sensor.sampled_at != thermal_sampled_at) {
      thermal_sampled_at = cold_sensor.sampled_at;
      pd_thermal_step(&thermal, &output_settings, drive.ma, cold_sensor.sixteenths_c, now);
    }
    if (thermal.demand_ma <= 0) {
      if (running) stop_drive();
      return;
    }
    uint16_t ma = (uint16_t)thermal.demand_ma / 50u * 50u;
    uint16_t floor_ma = pd_temp_drive_floor(&output_settings);
    if (ma < floor_ma) {
      /* Use the pilot's effective load resistance. Stay conservative when
       * no usable measurement exists. The converter cannot regulate below 0.8 V. */
      uint32_t floor_mv = response.load_mohm ? response.load_mohm * (uint32_t)floor_ma / 1000u : PD_MIN_MV;
      if (floor_mv > drive.mv) floor_mv = drive.mv;
      uint16_t mv = (uint16_t)(floor_mv * thermal.demand_ma / floor_ma);
      drive = (pd_drive){mv < PD_MIN_REF_MV ? PD_MIN_REF_MV : mv, floor_ma};
    } else {
      drive = pd_budget_drive(&output_settings, input_mv, (pd_drive){output_settings.voltage_mv, ma}, response.load_mohm);
    }
  }
  if (!running) {
    if (response.started) start_drive(drive);
    else start_monitored_drive(drive);
  } else if (!apply_drive(drive, now)) fail(FAULT_BUS, true);
}
static bool check_delivery(uint32_t now) {
  if (now - permission_changed_at >= READBACK_SETTLE_MS) {
    fault_code reason = readback_fault(permission);
    if (reason != FAULT_NONE) {
      if (fault != reason || active) fail(reason, true);
      return false;
    }
  }
  if (!measurement_ok || now - output_changed_at < OUTPUT_SETTLE_MS) {
    output_checked_at = now;
    return true;
  }

  /* Use the applied REF and scale the CV window at low voltage. Retain
   * the minimum current and voltage checks for open and shorted loads. */
  unsigned ref_mv = pd_reference_mv(programmed_ref);
  unsigned cv_margin = ref_mv < 3000u ? ref_mv / 5u : 600u;
  bool delivered = measured_ma >= 50u && measured_mv >= 100u &&
                   (measured_mv + cv_margin >= ref_mv ||
                    measured_ma + programmed_ma / 5u + 50u >= programmed_ma);
  bool bad = running ? pd_check_enabled(&output_settings, PD_CHECK_DELIVERY) && !delivered : output_present();
  uint32_t elapsed = now - output_checked_at;
  if (now - output_last_bad_at >= OUTPUT_GOOD_RESET_MS) output_bad_ms = 0;
  output_checked_at = now;
  if (bad) {
    uint32_t remaining = OUTPUT_BAD_MS - output_bad_ms;
    output_bad_ms += elapsed < remaining ? elapsed : remaining;
    output_last_bad_at = now;
  }
  if (output_bad_ms < OUTPUT_BAD_MS) return true;
  fault_code reason = running ? FAULT_OUTPUT_LOST : FAULT_OUTPUT_PRESENT;
  if (fault != reason || active) fail(reason, true);
  return false;
}
static bool reversed(thermal_point start, thermal_point now) {
  return now.hot <= start.hot - 2 * 16 && now.cold >= start.cold + 2 * 16;
}
static fault_code check_thermal_response(uint32_t now) {
  bool monitor = pd_check_enabled(&output_settings, PD_CHECK_RESPONSE);
  if (!response.started || (!monitor && response.verified)) return FAULT_NONE;
  const pd_setup_limits *limits = &output_settings.limits;
  uint32_t elapsed = now - response.checked_at;
  uint32_t mw = running ? (uint32_t)measured_mv * measured_ma / 1000u : 0;
  response.energy_mj += (uint64_t)mw * elapsed / 1000u;
  if (running) response.powered_ms += elapsed;
  response.checked_at = now;

  bool fresh_pair = pd_temp_fresh(&hot_sensor, now) && pd_temp_fresh(&cold_sensor, now);
  if (fresh_pair && !response.anchor_sampled) {
    response.anchor.hot = hot_sensor.sixteenths_c;
    response.anchor.cold = cold_sensor.sixteenths_c;
    response.pilot_low = response.anchor;
    response.anchor_sampled = true;
  }
  bool warm = response.anchor_sampled && response.anchor.hot - response.anchor.cold > 3 * 16;
  uint32_t timeout_s = warm ? limits->warm_timeout_s : limits->timeout_s;
  bool timed_out = now - response.anchor.at >= timeout_s * 1000u;
  if (!monitor) {
    response.verified = timed_out || response.energy_mj >= limits->response_j * 1000u;
    return FAULT_NONE;
  }
  if (!response.verified && timed_out) return FAULT_PROBE_DETACHED;
  if (!fresh_pair) return FAULT_NONE;
  if (response.hot_sampled_at == hot_sensor.sampled_at || response.cold_sampled_at == cold_sensor.sampled_at)
    return FAULT_NONE;
  response.hot_sampled_at = hot_sensor.sampled_at;
  response.cold_sampled_at = cold_sensor.sampled_at;
  thermal_point point = {.at = now, .energy_mj = response.energy_mj,
                         .powered_ms = response.powered_ms, .power_mw = mw,
                         .hot = hot_sensor.sixteenths_c, .cold = cold_sensor.sixteenths_c};
  int gap = point.hot - point.cold;
  if (!response.verified) {
    if (point.energy_mj >= 1000u && (!warm || gap < -16) && reversed(response.anchor, point))
      return FAULT_POLARITY_OR_PROBE_SWAP;
    /* A warm assembly may keep cooling after RUN. Wait for HOT to turn
     * upward and widen the separation from the paired pilot minimum. */
    if (warm && point.hot < response.pilot_low.hot) response.pilot_low = point;
    thermal_point low = response.pilot_low;
    bool low_power = (uint32_t)output_settings.voltage_mv * output_settings.current_ma < 5000000u;
    if (point.energy_mj < limits->response_j * 1000u ||
        point.hot - low.hot < (low_power ? limits->rise_low_hot : limits->rise_hot) ||
        gap - (low.hot - low.cold) < (low_power ? limits->rise_low_gap : limits->rise_gap)) return FAULT_NONE;
    response.verified = true;
    response.verified_at = now;
    response.history[0] = point;
    response.count = response.next = 1;
    return FAULT_NONE;
  }

  /* The anchor catches slow reversal even across zero demand. Require the
   * temperature ordering to reverse before declaring a warm run inverted. */
  if (running && gap < -16 && reversed(response.anchor, point)) return FAULT_POLARITY_OR_PROBE_SWAP;

  /* Keep the HOT peak beyond the rolling window while power is comparable. */
  thermal_point peak = response.hot_peak;
  if (running && mw >= 5000u) {
    uint32_t age = now - peak.at;
    uint32_t average_mw = age ? (point.energy_mj - peak.energy_mj) * 1000ull / age : mw;
    if (!peak.power_mw || mw + mw / 4u < peak.power_mw || average_mw + average_mw / 4u < peak.power_mw ||
        point.hot >= peak.hot) {
      response.hot_peak = point;
    } else if (peak.hot - point.hot >= limits->detach_hot &&
               peak.hot - peak.cold - gap >= limits->detach_gap) {
      return FAULT_PROBE_DETACHED;
    }
  }

  /* Cooling with a drop in power is expected. */
  for (unsigned i = 0; i < response.count && running; ++i) {
    thermal_point old = response.history[i];
    uint32_t age = now - old.at;
    if (age > RESPONSE_HISTORY_MS) continue;
    uint64_t energy = point.energy_mj - old.energy_mj;
    if (age >= 10000u && energy >= 20000u && gap < -16 && reversed(old, point))
      return FAULT_POLARITY_OR_PROBE_SWAP;
    if (!old.power_mw || age < 3000u || energy < 80000u ||
        point.powered_ms - old.powered_ms < age * 3u / 4u) continue;
    uint32_t average_mw = energy * 1000ull / age;
    bool comparable = mw + mw / 4u >= old.power_mw && average_mw + average_mw / 4u >= old.power_mw;
    int hot_drop = old.hot - point.hot;
    int cold_rise = point.cold - old.cold;
    bool approaches_start = point.hot <= response.anchor.hot + 24;
    if (comparable && hot_drop + cold_rise >= limits->detach_gap &&
        (hot_drop >= limits->detach_hot || (hot_drop >= limits->detach_hot / 2 && approaches_start)))
      return FAULT_PROBE_DETACHED;
    int old_gap = old.hot - old.cold;
    if (age >= 30000u && average_mw >= 45000u && gap >= -limits->flat_gap && gap <= limits->flat_gap &&
        old_gap >= -limits->flat_gap && old_gap <= limits->flat_gap &&
        hot_drop >= -limits->flat_motion && hot_drop <= limits->flat_motion &&
        cold_rise >= -limits->flat_motion && cold_rise <= limits->flat_motion)
      return FAULT_PROBE_DETACHED;
    /* The end of the pilot already established a thermal response. At the
     * first step, look for a stall rather than requiring another full rise. */
    if (age >= 10000u && age <= 30000u &&
        average_mw > old.power_mw + old.power_mw / 3u + 6000u &&
        point.hot - old.hot < (old.at == response.verified_at ? limits->step_initial_hot : limits->step_hot) &&
        point.cold - old.cold <= -limits->step_cold)
      return FAULT_PROBE_DETACHED;
  }

  unsigned last = (response.next + count_of(response.history) - 1u) % count_of(response.history);
  if (!response.count || now - response.history[last].at >= 1000u) {
    response.history[response.next] = point;
    response.next = (response.next + 1u) % count_of(response.history);
    if (response.count < count_of(response.history)) ++response.count;
  }
  return FAULT_NONE;
}
static void check_output(void) {
  bool interlocked = check_interlock();
  /* While a brief opening is being qualified, hardware already removed
   * power. Once disarmed, the OFF checks still run with the loop open. */
  if (interlocked && active) return;
  uint32_t now = milliseconds();
  if (active) {
    if (!pd_ready()) { fail(FAULT_PD, true); return; }
    fault_code reason = temperature_fault(now, &output_settings);
    if (reason != FAULT_NONE) { fail(reason, true); return; }
    if (!fan_ready()) { fail(FAULT_FAN, true); return; }
  }
  if (running) {
    uint32_t edge = interlock_edge;
    if (edge != driver_interlock_edge && time_us_32() - interlock_edge_us < READBACK_SETTLE_MS * 1000u)
      return;
    uint8_t mode, status;
    bool driver_faults = pd_check_enabled(&output_settings, PD_CHECK_DRIVER_FAULT);
    fault_code reason = readback_fault(true);
    if (reason == FAULT_NONE) {
      if (!driver_read(TPS_MODE_REG, &mode)) reason = FAULT_BUS;
      else if (mode != TPS_MODE_ON && (driver_faults || edge != driver_interlock_edge)) reason = FAULT_LOAD;
      else driver_interlock_edge = edge;
    }
    if (reason != FAULT_NONE) {
      fail(interlock_edge != driver_interlock_edge ? FAULT_INTERLOCK : reason, true);
      return;
    }
    if (driver_faults && !gpio_get(PD_DRIVER_FAULT_PIN)) { fail(FAULT_LOAD, true); return; }
    if (!driver_read(7, &status)) { fail(FAULT_BUS, true); return; }
    if (driver_faults && (status & TPS_FATAL_STATUS)) { fail(FAULT_LOAD, true); return; }
    constant_current = (status & 0x40u) != 0;
  }
  if (!check_delivery(now) || !measurement_ok || !active) return;

  bool pilot = pd_check_enabled(&output_settings, PD_CHECK_PILOT);
  if (running) {
    if (pd_check_enabled(&output_settings, PD_CHECK_OUTPUT_LIMIT)) check_limits();
    if (!active) return;
    if (measured_mv >= 2000u && measured_mv <= pd_reference_mv(programmed_ref) + 100u &&
        measured_ma && measured_ma >= pd_temp_drive_floor(&output_settings) && measured_ma <= programmed_ma * 105u / 100u &&
        now - ref_changed_at >= OUTPUT_SETTLE_MS)
      response.load_mohm = (uint16_t)((uint32_t)measured_mv * 1000u / measured_ma + 10u); /* Include shunt. */
    if (pilot && !response.verified) {
      uint16_t limit = pilot_current(available_current(), now);
      if (programmed_ma != limit) {
        if (!program_current(limit)) { fail(FAULT_BUS, true); return; }
        response.pilot_adjusted_at = now;
      }
    }
  }

  bool was_verified = response.verified;
  fault_code reason = check_thermal_response(now);
  if (reason != FAULT_NONE) { fail(reason, true); return; }
  if (!pilot || response.verified) {
    if (pilot && !was_verified && output_settings.mode == PD_MODE_TEMP) {
      pd_thermal_reset(&thermal, now);
      thermal_sampled_at = cold_sensor.sampled_at;
      if (cooling_needed()) thermal.demand_ma = pd_temp_drive_floor(&output_settings);
    }
    regulate_drive(now);
  } else if (output_settings.mode == PD_MODE_TEMP) {
    if (!response.started && cooling_needed()) start_pilot();
    else if (running && cold_sensor.sixteenths_c * 100 <= output_settings.limits.temp_min_cc * 16) {
      if (stop_drive()) response.started = false;
    }
  }
}
static bool save_profile(void) {
  if (active || !flash_valid || !pd_valid(&settings)) return false;
  pd_profile record; pd_profile_make(&record, &settings);
  const void *stored = FLASH_VIEW(PROFILE_OFFSET);
  if (!saved_valid || memcmp(&record, stored, sizeof record) != 0) {
    kill();
    saved_valid = write_flash_page(PROFILE_OFFSET, &record, sizeof record, true) &&
                  pd_profile_read(stored, &saved_settings);
  }
  /* SAVE can arm a later cold boot after the STOP used to edit the profile. */
  if (saved_valid && pd_check_enabled(&saved_settings, PD_CHECK_AUTOSTART) &&
      (fault == FAULT_NONE || fault == FAULT_STOP)) {
    if (!retain_fault(JOURNAL_AUTOSTART)) return false;
    watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = 0;
    watchdog_hw->scratch[LEGACY_STOP_SCRATCH_INDEX] = 0;
  }
  return saved_valid;
}
static void reply(const char *text) { mailbox.reply = text; }
static void target_text(char *text, size_t size, int centi_c) {
  unsigned magnitude = centi_c < 0 ? (unsigned)-centi_c : (unsigned)centi_c;
  snprintf(text, size, "%s%u.%02u", centi_c < 0 ? "-" : "", magnitude / 100u, magnitude % 100u);
}
static void status_checks(char *text, size_t size) {
  size_t length = 0;
  for (unsigned i = 0; i < PD_CHECK_COUNT; ++i)
    length += snprintf(text + length, size - length, "%s\"%s\":%u",
                       i ? "," : "", pd_check_names[i], (unsigned)pd_check_enabled(&settings, (pd_check)i));
}
static void status_overrides(char *text, size_t size) {
  /* Each group covers consecutive fields in order of the command arguments. */
#define FIELD_RANGE(first, last) offsetof(pd_settings, first), \
  offsetof(pd_settings, last) + sizeof(((pd_settings *)0)->last) - offsetof(pd_settings, first)
  static const struct { const char *name; size_t offset, size; } groups[] = {
    {"hot", FIELD_RANGE(limits.hot_cutoff_cc, limits.hot_cutoff_cc)},
    {"cold", FIELD_RANGE(limits.cold_floor_cc, limits.cold_cutoff_cc)},
    {"temp", FIELD_RANGE(limits.temp_min_cc, limits.temp_max_cc)},
    {"fan", FIELD_RANGE(limits.fan_mode, limits.fan_max_rpm)},
    {"pilot", FIELD_RANGE(limits.pilot_ma, limits.pilot_mw)},
    {"response", FIELD_RANGE(limits.rise_hot, limits.warm_timeout_s)},
    {"detach", FIELD_RANGE(limits.detach_hot, limits.step_cold)},
    {"budget", FIELD_RANGE(runtime.input_ma, runtime.efficiency_pct)},
    {"pd", FIELD_RANGE(runtime.pd_min_mv, runtime.pd_qualify_ms)},
    {"pilot-start", FIELD_RANGE(runtime.pilot_start_ma, runtime.pilot_start_ma)},
    {"control", FIELD_RANGE(runtime.slew_ma_per_s, runtime.temp_drive_floor_ma)},
    {"probes", FIELD_RANGE(runtime.probe_age_ms, runtime.probe_failures)},
  };
#undef FIELD_RANGE
  pd_settings defaults;
  pd_defaults(&defaults);
  const uint8_t *selected = (const uint8_t *)&settings, *baseline = (const uint8_t *)&defaults;
  size_t length = 0;
  *text = '\0';
  if (!pd_electrical_in_band(settings.voltage_mv, settings.current_ma))
    length += snprintf(text + length, size - length, "\"set\"");
  if (!pd_gains_in_band(settings.kp_ma_per_c, settings.ki_ma_per_c_s))
    length += snprintf(text + length, size - length, "%s\"gains\"", length ? "," : "");
  for (unsigned i = 0; i < count_of(groups); ++i) {
    if (memcmp(selected + groups[i].offset, baseline + groups[i].offset, groups[i].size) != 0)
      length += snprintf(text + length, size - length, "%s\"%s\"", length ? "," : "", groups[i].name);
  }
}
static void status(void) {
  char hot[85], cold[85]; /* Each probe object needs at most 85 bytes including NUL. */
  static char checks[320], overrides[160];
  char target[12];
  status_checks(checks, sizeof checks);
  status_overrides(overrides, sizeof overrides);
  uint32_t now = milliseconds();
  pd_temp_json(&hot_sensor, now, "hot", hot, sizeof hot);
  pd_temp_json(&cold_sensor, now, "cold", cold, sizeof cold);
  target_text(target, sizeof target, settings.target_centi_c);
  unsigned demand = active && settings.mode == PD_MODE_TEMP ? (unsigned)thermal.demand_ma : 0u;
  const pd_setup_limits *l = &settings.limits;
  const pd_runtime_limits *r = &settings.runtime;
  uint16_t floor_ma = pd_temp_drive_floor(&settings);
  const char *fan_mode = l->fan_mode == PD_FAN_REQUIRED ? "REQUIRED" : l->fan_mode == PD_FAN_ANY ? "ANY" : "OFF";
  snprintf(reply_text, sizeof reply_text,
    "{\"run\":%u,\"cc\":%u,\"pd\":%u,\"fault\":\"%s\",\"set_mv\":%u,\"limit_ma\":%u,\"approx_mv\":%u,\"approx_ma\":%u,\"input_mv\":%u,\"saved\":%u,\"boot_ready\":1,"
    "\"active\":%u,\"commissioning\":%u,\"fan_ready\":%u,\"stopped\":%u,\"mode\":\"%s\",\"target_c\":%s,\"kp\":%u,\"ki\":%u,\"drive_ma\":%u,\"demand_ma\":%u,\"duty_pct\":%u,"
    "\"limits\":{\"unlocked\":%u,\"hot_cutoff_cc\":%d,\"cold_floor_cc\":%d,\"cold_cutoff_cc\":%d,\"temp_min_cc\":%d,\"temp_max_cc\":%d,"
    "\"fan_mode\":\"%s\",\"fan_min_rpm\":%u,\"fan_max_rpm\":%u,\"pilot_ma\":%u,\"pilot_mw\":%u,"
    "\"rise_hot\":%u,\"rise_gap\":%u,\"rise_low_hot\":%u,\"rise_low_gap\":%u,\"response_j\":%u,\"timeout_s\":%u,\"warm_timeout_s\":%u,"
    "\"detach_hot\":%u,\"detach_gap\":%u,\"flat_gap\":%u,\"flat_motion\":%u,\"step_hot\":%u,\"step_initial_hot\":%u,\"step_cold\":%u,"
    "\"input_ma\":%u,\"reserve_mw\":%u,\"efficiency_pct\":%u,\"pd_min_mv\":%u,\"pd_max_mv\":%u,\"pd_qualify_ms\":%u,"
    "\"pilot_start_ma\":%u,\"slew_ma_per_s\":%u,\"temp_drive_floor_ma\":%u,\"probe_age_ms\":%u,\"probe_failures\":%u},\"checks\":{%s},\"overrides\":[%s],%s,%s}",
    (unsigned)running, (unsigned)constant_current, (unsigned)pd_ready(), fault_names[fault],
    (unsigned)settings.voltage_mv, (unsigned)settings.current_ma, (unsigned)measured_mv,
    (unsigned)measured_ma, (unsigned)input_mv, (unsigned)saved_valid,
    (unsigned)active, (unsigned)(active && pd_check_enabled(&settings, PD_CHECK_PILOT) && !response.verified), (unsigned)fan_ready(), (unsigned)stopped(),
    settings.mode == PD_MODE_TEMP ? "TEMP" : "FIXED", target,
    (unsigned)settings.kp_ma_per_c, (unsigned)settings.ki_ma_per_c_s,
    running ? (unsigned)programmed_ma : 0u, demand, !demand ? 0u : demand >= floor_ma ? 100u : demand * 100u / floor_ma,
    (unsigned)settings.limits_unlocked, l->hot_cutoff_cc, l->cold_floor_cc, l->cold_cutoff_cc, l->temp_min_cc, l->temp_max_cc,
    fan_mode, l->fan_min_rpm, l->fan_max_rpm, l->pilot_ma, l->pilot_mw,
    l->rise_hot, l->rise_gap, l->rise_low_hot, l->rise_low_gap, l->response_j, l->timeout_s, l->warm_timeout_s,
    l->detach_hot, l->detach_gap, l->flat_gap, l->flat_motion, l->step_hot, l->step_initial_hot, l->step_cold,
    r->input_ma, r->reserve_mw, r->efficiency_pct, r->pd_min_mv, r->pd_max_mv, r->pd_qualify_ms,
    r->pilot_start_ma, r->slew_ma_per_s, r->temp_drive_floor_ma, r->probe_age_ms, r->probe_failures, checks, overrides, hot, cold);
  reply(reply_text);
}
static void change_setup_limits(const pd_command *c) {
  if (active) { reply("ERR STOP_FIRST"); return; }
  pd_settings next = settings;
  pd_setup_limits *l = &next.limits;
  pd_runtime_limits *r = &next.runtime;
  const uint16_t *v = c->values;
  if (c->kind == CMD_ALLOW_SUBAMBIENT) {
    l->cold_floor_cc = c->enabled ? PD_PROBE_MIN_CC : PD_FLOOR_DEFAULT_CC;
  } else switch (c->limit) {
  case LIMIT_HOT:
    l->hot_cutoff_cc = c->temperatures[0]; break;
  case LIMIT_COLD:
    l->cold_floor_cc = c->temperatures[0]; l->cold_cutoff_cc = c->temperatures[1]; break;
  case LIMIT_TEMP:
    l->temp_min_cc = c->temperatures[0]; l->temp_max_cc = c->temperatures[1]; break;
  case LIMIT_FAN:
    l->fan_mode = c->fan_mode;
    if (c->fan_mode == PD_FAN_REQUIRED) { l->fan_min_rpm = v[0]; l->fan_max_rpm = v[1]; }
    break;
  case LIMIT_PILOT:
    l->pilot_ma = v[0]; l->pilot_mw = v[1]; break;
  case LIMIT_RESPONSE:
    l->rise_hot = v[0]; l->rise_gap = v[1]; l->rise_low_hot = v[2]; l->rise_low_gap = v[3];
    l->response_j = v[4]; l->timeout_s = v[5]; l->warm_timeout_s = v[6]; break;
  case LIMIT_DETACH:
    l->detach_hot = v[0]; l->detach_gap = v[1]; l->flat_gap = v[2]; l->flat_motion = v[3];
    l->step_hot = v[4]; l->step_initial_hot = v[5]; l->step_cold = v[6]; break;
  case LIMIT_BUDGET:
    r->input_ma = v[0]; r->reserve_mw = v[1]; r->efficiency_pct = v[2]; break;
  case LIMIT_PD:
    r->pd_min_mv = v[0]; r->pd_max_mv = v[1];
    if (c->enabled) r->pd_qualify_ms = v[2];
    break;
  case LIMIT_PILOT_START:
    r->pilot_start_ma = v[0]; break;
  case LIMIT_CONTROL:
    r->slew_ma_per_s = v[0]; r->temp_drive_floor_ma = v[1]; break;
  case LIMIT_PROBES:
    r->probe_age_ms = v[0]; r->probe_failures = v[1]; break;
  case LIMIT_CHECK:
    if (c->check == PD_CHECK_CORE0_STALL) next.core0_stall_disabled = !c->enabled;
    else if (c->enabled) r->checks |= PD_CHECK_BIT(c->check);
    else r->checks &= ~PD_CHECK_BIT(c->check);
    break;
  }
  next.target_centi_c = pd_clamp_target(l, settings.target_centi_c);
  if (!pd_settings_valid(&next)) { reply("ERR COMMAND_OR_LIMITS"); return; }
  if (!next.limits_unlocked && !pd_defaults_band(&next)) { reply("ERR UNLOCK_LIMITS"); return; }
  bool fan_changed = l->fan_mode != settings.limits.fan_mode || l->fan_min_rpm != settings.limits.fan_min_rpm ||
                     l->fan_max_rpm != settings.limits.fan_max_rpm;
  const pd_runtime_limits *old = &settings.runtime;
  bool pd_changed = ((r->checks ^ old->checks) & (PD_CHECK_BIT(PD_CHECK_PD_WINDOW) | PD_CHECK_BIT(PD_CHECK_PD_FAULT))) ||
                    r->pd_min_mv != old->pd_min_mv || r->pd_max_mv != old->pd_max_mv ||
                    r->pd_qualify_ms != old->pd_qualify_ms;
  settings = next;
  if (pd_changed) pd_qualified = session.ready_previous = false;
  if (fan_changed || pd_changed) configure_fan();
  configure_probes();
  reply(c->kind == CMD_ALLOW_SUBAMBIENT ? "OK ALLOW-SUBAMBIENT" : "OK LIMITS");
}
static void execute_command(pd_command c) {
  if (boot_pending) { reply("ERR BOOT_PENDING"); return; }
  if (c.kind != CMD_STATUS && c.kind != CMD_HELP) boot_autostart = false;
  switch (c.kind) {
  case CMD_SET:
    if (active) { reply("ERR STOP_FIRST"); return; }
    reply(pd_set(&settings, c.voltage_mv, c.current_ma) ? "OK SET" : "ERR UNLOCK_LIMITS"); break;
  case CMD_MODE:
    if (active) { reply("ERR STOP_FIRST"); return; }
    settings.mode = c.mode; reply("OK MODE"); break;
  case CMD_TARGET:
    if (c.target_centi_c < PD_PROBE_MIN_CC || c.target_centi_c > PD_PROBE_MAX_CC) {
      reply("ERR COMMAND_OR_LIMITS"); return;
    }
    settings.target_centi_c = output_settings.target_centi_c =
      pd_clamp_target(&settings.limits, c.target_centi_c);
    if (c.target_centi_c != settings.target_centi_c) {
      const char prefix[] = "OK TARGET CLAMPED ";
      memcpy(reply_text, prefix, sizeof prefix);
      target_text(reply_text + sizeof prefix - 1u, sizeof reply_text - sizeof prefix + 1u,
                  settings.target_centi_c);
      reply(reply_text);
    } else reply("OK TARGET");
    break;
  case CMD_ALLOW_SUBAMBIENT:
  case CMD_LIMITS:
    change_setup_limits(&c); break;
  case CMD_UNLOCK_LIMITS:
  case CMD_LOCK_LIMITS:
    if (active) { reply("ERR STOP_FIRST"); return; }
    if (c.kind == CMD_LOCK_LIMITS && !pd_defaults_band(&settings)) {
      reply("ERR RESTORE_SAFE_LIMITS"); return;
    }
    settings.limits_unlocked = c.kind == CMD_UNLOCK_LIMITS;
    reply(settings.limits_unlocked ? "OK UNLOCK LIMITS" : "OK LOCK LIMITS"); break;
  case CMD_GAINS:
    if (active) { reply("ERR STOP_FIRST"); return; }
    if (!settings.limits_unlocked && !pd_gains_in_band(c.kp_ma_per_c, c.ki_ma_per_c_s)) {
      reply("ERR UNLOCK_LIMITS"); return;
    }
    settings.kp_ma_per_c = c.kp_ma_per_c; settings.ki_ma_per_c_s = c.ki_ma_per_c_s;
    reply("OK GAINS"); break;
  case CMD_RUN:
    if (check_interlock()) { reply("ERR RUN_CHECK_STATUS"); break; }
    if (!active) start_output();
    reply(active ? "OK RUN" : "ERR RUN_CHECK_STATUS"); break;
  case CMD_STOP:
    reply(stop_output() ? "OK STOP" : fault == FAULT_SAVE ? "ERR STOP_FLASH" : "ERR STOP_BUS"); break;
  case CMD_SAVE:
    if (active) reply("ERR STOP_FIRST");
    else {
      bool ok = save_profile(); if (!ok) fail(FAULT_SAVE, true);
      reply(ok ? "OK SAVE" : "ERR SAVE");
    }
    break;
  case CMD_CLEAR:
    if (active) { reply("ERR STOP_FIRST"); break; }
    if (session.safety_latched || check_interlock()) { reply("ERR RUN_REQUIRED"); break; }
    fault = FAULT_NONE;
    gpio_put(PD_FAULT_LED_PIN, false); reply("OK CLEAR"); break;
  case CMD_STATUS:
    if (mailbox.read_telemetry) {
      uint32_t now = milliseconds();
      mailbox.telemetry = (pd_user_status){
        .set_mv = settings.voltage_mv, .limit_ma = settings.current_ma, .measured_mv = measured_mv,
        .measured_ma = measured_ma, .input_mv = input_mv, .target_centi_c = settings.target_centi_c,
        .hot_sixteenths_c = hot_sensor.sixteenths_c, .cold_sixteenths_c = cold_sensor.sixteenths_c,
        .active = active, .running = running, .temp_mode = settings.mode == PD_MODE_TEMP,
        .pd_ready = pd_ready(), .fan_ready = fan_ready(), .hot_valid = pd_temp_fresh(&hot_sensor, now),
        .cold_valid = pd_temp_fresh(&cold_sensor, now), .fault = fault_names[fault],
      };
      reply("OK STATUS");
    } else status();
    break;
  case CMD_BOOT:
    stop_drive(); kill(); reply("OK BOOT");
    boot_pending = true; boot_deadline = milliseconds() + 50u; break;
  case CMD_HELP:
    reply("SET <mV> <mA> | MODE FIXED/TEMP | TARGET <C> | GAINS <Kp> <Ki> | "
          "UNLOCK LIMITS | LOCK LIMITS | LIMITS HOT/COLD/TEMP/FAN/PILOT/PILOT-START/RESPONSE/DETACH/BUDGET/PD/CONTROL/PROBES | LIMITS CHECK <name> ON/OFF | SAVE | RUN/START | STOP | STATUS | CLEAR | BOOT"); break;
  default: reply("ERR COMMAND"); break;
  }
}
static void service_mailbox(void) {
  if (atomic_load_explicit(&mailbox.state, memory_order_acquire) != MAILBOX_REQUEST) return;
  execute_command(mailbox.request);
  atomic_store_explicit(&mailbox.state, MAILBOX_RESPONSE, memory_order_release);
}

static bool usb_started, usb_attached, usb_boot_pending;
static const char *request(pd_command command, pd_user_status *telemetry) {
  if (get_core_num() != 0) return "ERR CORE";
  mailbox.request = command;
  mailbox.read_telemetry = telemetry != NULL;
  atomic_store_explicit(&mailbox.state, MAILBOX_REQUEST, memory_order_release);
  while (atomic_load_explicit(&mailbox.state, memory_order_acquire) != MAILBOX_RESPONSE) {
    if (usb_started) tud_task();
    tight_loop_contents();
  }
  const char *text = mailbox.reply;
  if (telemetry && text[0] == 'O') *telemetry = mailbox.telemetry;
  atomic_store_explicit(&mailbox.state, MAILBOX_IDLE, memory_order_relaxed);
  return text;
}
bool pd_user_set(uint16_t mv, uint16_t ma) {
  return request((pd_command){.kind = CMD_SET, .voltage_mv = mv, .current_ma = ma}, NULL)[0] == 'O';
}
bool pd_user_temp_mode(bool enabled) {
  return request((pd_command){.kind = CMD_MODE, .mode = enabled ? PD_MODE_TEMP : PD_MODE_FIXED}, NULL)[0] == 'O';
}
bool pd_user_target(int16_t centi_c) {
  return request((pd_command){.kind = CMD_TARGET, .target_centi_c = centi_c}, NULL)[0] == 'O';
}
bool pd_user_start(void) { return request((pd_command){.kind = CMD_RUN}, NULL)[0] == 'O'; }
bool pd_user_stop(void) { return request((pd_command){.kind = CMD_STOP}, NULL)[0] == 'O'; }
bool pd_user_read_status(pd_user_status *status) {
  return status && request((pd_command){.kind = CMD_STATUS}, status)[0] == 'O';
}
static void cdc_send_line(const char *text) { tud_cdc_write_str(text); tud_cdc_write_str("\r\n"); tud_cdc_write_flush(); }
static void command(const char *line) {
  pd_command parsed;
  if (!pd_parse_command(line, &parsed)) { cdc_send_line("ERR COMMAND_OR_LIMITS"); return; }
  const char *text = request(parsed, NULL);
  cdc_send_line(text);
  if (parsed.kind == CMD_BOOT && text[0] == 'O') usb_boot_pending = true;
}
static void usb_task(void) {
  static char line[64]; static unsigned length; static bool overflow;
  bool present = atomic_load_explicit(&program_present, memory_order_relaxed);
  if (present && !usb_started) {
    tusb_rhport_init_t init = {.role = TUSB_ROLE_DEVICE, .speed = TUSB_SPEED_FULL};
    usb_started = tusb_init(0, &init); usb_attached = usb_started;
  } else if (usb_started && present != usb_attached) {
    if (present) tud_connect(); else tud_disconnect();
    usb_attached = present;
  }
  if (!present) { length = 0; overflow = false; }
  if (!usb_started) return;
  tud_task(); /* USB detach does not change an operating PD output. */
  if (!present || !tud_cdc_connected()) { length = 0; overflow = false; return; }
  if (tud_cdc_write_available() < CFG_TUD_CDC_TX_BUFSIZE || usb_boot_pending) return;
  unsigned budget = 64;
  while (budget-- && tud_cdc_available()) {
    char ch; tud_cdc_read(&ch, 1);
    if (ch == '\r' || ch == '\n') {
      if (!length && !overflow) continue;
      if (overflow) cdc_send_line("ERR LINE_TOO_LONG"); else { line[length] = 0; command(line); }
      length = 0; overflow = false; break;
    }
    if (ch >= 'a' && ch <= 'z') ch = (char)(ch - 'a' + 'A');
    if (ch < ' ' && ch != '\t') { overflow = true; continue; }
    if (length < sizeof line - 1) line[length++] = ch; else overflow = true;
  }
}
static void poll_power(void) {
  measurement_ok = measure();
  uint32_t now = milliseconds();
  bool was_qualified = pd_qualified;
  pd_qualified = pd_session_tick(&session, pd_ready(), now, settings.runtime.pd_qualify_ms);
  bool input_fault = check_input_fault(was_qualified || pd_qualified || active);
  if (!measurement_ok && !session.safety_latched) fail(FAULT_ADC, true);
  update_fan(now, pd_qualified && !input_fault);
  if (active && core0_stalled()) fail(FAULT_CORE0_STALL, true);
  check_output();
  if (boot_autostart && !session.safety_latched && pd_qualified && fan_ready() &&
      !waiting_for_probe(temperature_fault(now, &settings))) {
    start_output();
    if (active || session.safety_latched) boot_autostart = false;
  }
}
static void supervise_once(void) {
  poll_power();
  service_mailbox();
  if (boot_pending && (int32_t)(milliseconds() - boot_deadline) >= 0) {
    kill(); watchdog_disable(); reset_usb_boot(0, 0); /* No ROM activity GPIO. */
  }
  if (!boot_pending) {
    pd_temp_tick(&hot_sensor, &pd_onewire_bus, milliseconds());
    pd_temp_tick(&cold_sensor, &pd_onewire_bus, milliseconds());
  }
  watchdog_update();
}
static void supervisor(void) {
  gpio_init_safe(); kill();
  pd_onewire_init(PD_HOT_SENSOR_PIN); pd_onewire_init(PD_COLD_SENSOR_PIN);
  pd_temp_init(&hot_sensor, PD_HOT_SENSOR_PIN, milliseconds());
  pd_temp_init(&cold_sensor, PD_COLD_SENSOR_PIN, milliseconds());
  bool watchdog_reset = watchdog_enable_caused_reboot();
  watchdog_enable(500, false);
  flash_valid = flash_identify();
  pd_defaults(&settings);
  saved_valid = flash_valid && pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &saved_settings);
  if (saved_valid) settings = saved_settings;
  configure_fan();
  configure_probes();
  restore_session(watchdog_reset);
  while (1) {
    supervise_once();
    sleep_ms(10);
  }
}

static void core0_alive(void) {
  atomic_store_explicit(&core0_heartbeat, milliseconds(), memory_order_relaxed);
}
int main(void) {
  pd_usb_identity_init();
  flash_safe_execute_core_init();
  core0_alive();
  multicore_launch_core1(supervisor);
  core0_alive();
  user_setup();
  while (1) {
    core0_alive();
    usb_task();
    user_loop();
    sleep_ms(1);
  }
}
