#include "pico/stdlib.h"
#include "pico/bootrom.h"
#include "hardware/adc.h"
#include "hardware/i2c.h"
#include "hardware/flash.h"
#include "hardware/watchdog.h"
#include "hardware/structs/adc.h"
#include "hardware/structs/watchdog.h"
#include "hardware/sync.h"
#include "tusb.h"
#include "command.h"
#include "profile.h"
#include "session.h"
#include "usb_identity.h"
#include "temperature.h"
#include "thermal_control.h"
#include <stdio.h>
#include <string.h>

#define FAULT_TAG 0x53414600u
#define FAULT_TAG_MASK 0xFFFFFF00u
/* ROM USB uses scratch 0/1; SDK/ROM reboot uses 4–7. */
#define FAULT_SCRATCH_INDEX 2u
#define STOP_SCRATCH_INDEX 3u
#define STOP_TAG 0x53544F50u
#define STOP_DEBOUNCE_MS 25u
#define STOP_PD_ABSENT_MV 6000u
#define FAN_WINDOW_MS 500u
#define FAN_READY_WINDOWS 4u
#define FAN_MIN_RPM 900u
#define FAN_PULSES_PER_REV 2u
#define RESPONSE_WINDOW_MS 25000u
#define RESPONSE_CURRENT_MA 1000u
#define RESPONSE_POWER_UW 8000000u
#define RESPONSE_HOT_RISE (2 * 16)
#define RESPONSE_MIN_DELTA (3 * 16)
#define RESPONSE_TREND_TOLERANCE 16
#define LIMIT_WINDOW_SAMPLES 4u
#define I2C_TIMEOUT_US 10000u
#define PROFILE_OFFSET (PD_PROFILE_ADDRESS - XIP_BASE)
_Static_assert(PICO_FLASH_SIZE_BYTES == 16u * 1024u * 1024u, "W25Q128JVSIQ is 16 MiB");
_Static_assert(PROFILE_OFFSET + FLASH_SECTOR_SIZE == PICO_FLASH_SIZE_BYTES, "Profile reserves the final sector");

/* These numeric fault codes are retained across watchdog resets. */
typedef enum {
  FAULT_NONE = 0, FAULT_ADC = 1, FAULT_PD = 2, FAULT_SETTINGS = 3, FAULT_BUS = 4,
  FAULT_LOAD = 5, FAULT_LIMIT = 6, FAULT_SAVE = 7, FAULT_OVERTEMP = 8,
  FAULT_HOT_SENSOR = 9, FAULT_RESET = 10, FAULT_COLD_SENSOR = 11,
  FAULT_COLD_OVERTEMP = 12, FAULT_POLARITY_OR_PROBE_SWAP = 13,
  FAULT_PROBE_DETACHED = 14, FAULT_FAN = 15
} fault_code;
static const char *const fault_names[] = {
  [FAULT_NONE] = "NONE", [FAULT_ADC] = "ADC", [FAULT_PD] = "PD",
  [FAULT_SETTINGS] = "SETTINGS", [FAULT_BUS] = "BUS", [FAULT_LOAD] = "LOAD",
  [FAULT_LIMIT] = "LIMIT", [FAULT_SAVE] = "SAVE", [FAULT_OVERTEMP] = "OVERTEMP",
  [FAULT_HOT_SENSOR] = "HOT_SENSOR", [FAULT_RESET] = "RESET_OR_PROTECTION",
  [FAULT_COLD_SENSOR] = "COLD_SENSOR", [FAULT_COLD_OVERTEMP] = "COLD_OVERTEMP",
  [FAULT_POLARITY_OR_PROBE_SWAP] = "POLARITY_OR_PROBE_SWAP",
  [FAULT_PROBE_DETACHED] = "PROBE_DETACHED", [FAULT_FAN] = "FAN_FAULT"
};

typedef struct {
  uint32_t checked_at, powered_ms;
  int16_t hot_start, cold_start;
  bool started, verified;
} thermal_response;

static thermal_response response;
static volatile uint32_t tach_pulses;
static struct {
  uint32_t sampled_at, sampled_pulses;
  unsigned good_windows;
  bool sampling;
} fan;
static uint32_t stop_changed_at, stop_pd_present_at;
static bool stop_down;
static pd_settings settings, saved_settings, output_settings;
static pd_session session;
static pd_temperature hot_sensor, cold_sensor;
static pd_thermal_control thermal;
static bool active, running, constant_current, measurement_ok, saved_valid, usb_started, usb_attached, flash_valid;
static uint16_t measured_mv, measured_ma, input_mv, program_mv, programmed_ma;
static uint32_t thermal_sampled_at;
static uint32_t limit_mv_sum, limit_ma_sum;
static uint8_t limit_samples, excessive_windows;
static fault_code fault;
static uint32_t boot_deadline;
static bool boot_pending, program_present;
static uint32_t milliseconds(void) { return (uint32_t)to_ms_since_boot(get_absolute_time()); }
uint32_t tusb_time_millis_api(void) { return milliseconds(); }
static void kill(void) {
  gpio_put(PD_PERMISSION_PIN, false); gpio_put(PD_RUN_LED_PIN, false);
  active = running = constant_current = false;
}
static void fail(fault_code reason, bool protective) {
  kill();
  if (protective || !session.safety_latched) fault = reason;
  if (protective) watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | reason;
  pd_session_fault(&session, protective);
  gpio_put(PD_FAULT_LED_PIN, true);
}
static fault_code restore_fault(bool watchdog_reset) {
  uint32_t retained = watchdog_hw->scratch[FAULT_SCRATCH_INDEX];
  if ((retained & FAULT_TAG_MASK) == FAULT_TAG) {
    uint32_t code = retained & ~FAULT_TAG_MASK;
    if (code > FAULT_NONE && code < count_of(fault_names)) return (fault_code)code;
    /* Older firmware stored the same tag with a legacy byte (0x45). */
  } else if (!watchdog_reset) return FAULT_NONE;
  watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | FAULT_RESET;
  return FAULT_RESET;
}
void isr_hardfault(void) {
  kill(); (void)restore_fault(true); /* Preserve a previously retained reason. */
  while (1) tight_loop_contents();
}
static void tach_edge(unsigned pin, uint32_t events) {
  if (pin == PD_FAN_TACH_PIN && (events & GPIO_IRQ_EDGE_FALL)) ++tach_pulses;
}
static void gpio_init_safe(void) {
  const unsigned outputs[] = {PD_PERMISSION_PIN, PD_RUN_LED_PIN, PD_FAULT_LED_PIN};
  for (unsigned i = 0; i < count_of(outputs); ++i) {
    gpio_init(outputs[i]); gpio_put(outputs[i], false); gpio_set_dir(outputs[i], GPIO_OUT);
  }
  gpio_init(PD_DRIVER_FAULT_PIN); gpio_set_dir(PD_DRIVER_FAULT_PIN, GPIO_IN); gpio_pull_up(PD_DRIVER_FAULT_PIN);
  gpio_init(PD_PD_FAULT_PIN); gpio_set_dir(PD_PD_FAULT_PIN, GPIO_IN); gpio_disable_pulls(PD_PD_FAULT_PIN);
  gpio_init(PD_FAN_TACH_PIN); gpio_set_dir(PD_FAN_TACH_PIN, GPIO_IN); gpio_disable_pulls(PD_FAN_TACH_PIN);
  gpio_set_irq_enabled_with_callback(PD_FAN_TACH_PIN, GPIO_IRQ_EDGE_FALL, true, tach_edge);
  gpio_init(PD_STOP_PIN); gpio_set_dir(PD_STOP_PIN, GPIO_IN); gpio_pull_up(PD_STOP_PIN);
  i2c_init(i2c0, 100000);
  gpio_set_function(PD_I2C_SDA_PIN, GPIO_FUNC_I2C); gpio_set_function(PD_I2C_SCL_PIN, GPIO_FUNC_I2C);
  gpio_disable_pulls(PD_I2C_SDA_PIN); gpio_disable_pulls(PD_I2C_SCL_PIN); /* Board has external pull-ups. */
  adc_init();
  adc_gpio_init(PD_CURRENT_ADC_PIN); adc_gpio_init(PD_VOLTAGE_ADC_PIN);
  adc_gpio_init(PD_INPUT_ADC_PIN); adc_gpio_init(PD_PROGRAM_ADC_PIN);
}
static bool flash_identify(void) {
  uint8_t tx[] = {0x9F,0,0,0}, rx[4];
  uint32_t interrupts = save_and_disable_interrupts();
  flash_do_cmd(tx, rx, sizeof tx);
  restore_interrupts(interrupts);
  return rx[1] == 0xEF && rx[2] == 0x40 && rx[3] == 0x18;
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
  if (program_mv >= PD_USB_ATTACH_MV) program_present = true;
  else if (program_mv <= PD_USB_DETACH_MV) program_present = false;
  return true;
}
static bool pd_ready(void) {
  return measurement_ok && input_mv >= 18000u && input_mv <= 22000u && !gpio_get(PD_PD_FAULT_PIN);
}
static bool fan_ready(void) { return fan.good_windows >= FAN_READY_WINDOWS; }
static void update_fan(uint32_t now, bool qualified) {
  uint32_t pulses = tach_pulses; /* Single writer in the GPIO IRQ; count wraps naturally. */
  if (!qualified || !fan.sampling) {
    fan.sampling = qualified;
    fan.sampled_at = now;
    fan.sampled_pulses = pulses;
    fan.good_windows = 0;
    return;
  }
  uint32_t elapsed = now - fan.sampled_at;
  if (elapsed < FAN_WINDOW_MS) return;
  uint32_t min_pulses = (FAN_MIN_RPM * FAN_PULSES_PER_REV * elapsed + 59999u) / 60000u;
  if (pulses - fan.sampled_pulses < min_pulses) fan.good_windows = 0;
  else if (!fan_ready()) ++fan.good_windows;
  fan.sampled_at = now;
  fan.sampled_pulses = pulses;
}
static bool stop_latched(void) { return watchdog_hw->scratch[STOP_SCRATCH_INDEX] == STOP_TAG; }
static void check_stop(uint32_t now) {
  /* A PD fault alone is insufficient to release a physical STOP. */
  if (!measurement_ok || input_mv >= STOP_PD_ABSENT_MV) stop_pd_present_at = now;
  bool down = !gpio_get(PD_STOP_PIN);
  if (down != stop_down) {
    stop_down = down;
    stop_changed_at = now;
  }
  if (stop_down && now - stop_changed_at >= STOP_DEBOUNCE_MS) {
    watchdog_hw->scratch[STOP_SCRATCH_INDEX] = STOP_TAG;
    pd_session_cancel(&session);
    if (active) kill();
  } else if (!stop_down && now - stop_pd_present_at >= PD_SESSION_QUALIFY_MS) {
    watchdog_hw->scratch[STOP_SCRATCH_INDEX] = 0;
  }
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
  /* TPS55289 §7.6.2: the live target and its enable bit share one register.
   * Leave REF unchanged at runtime (§7.6.1 requires LSB before MSB). */
  if (!driver_write_verified(TPS_IOUT_LIMIT, pd_current_code(ma))) return false;
  programmed_ma = ma;
  return true;
}
static bool enable_output(bool enable) {
  if (!driver_write_verified(6, enable ? TPS_MODE_ON : TPS_MODE_OFF)) return false;
  running = enable;
  if (enable && !response.started) {
    response.started = true;
    response.hot_start = hot_sensor.sixteenths_c;
    response.cold_start = cold_sensor.sixteenths_c;
  }
  response.checked_at = milliseconds();
  constant_current = false;
  limit_samples = excessive_windows = 0;
  limit_mv_sum = limit_ma_sum = 0;
  gpio_put(PD_RUN_LED_PIN, enable);
  return true;
}
static fault_code temperature_fault(uint32_t now) {
  bool hot_fresh = pd_temp_fresh(&hot_sensor, now);
  bool cold_fresh = pd_temp_fresh(&cold_sensor, now);
  if (hot_fresh && hot_sensor.sixteenths_c > PD_HOT_LIMIT_SIXTEENTHS_C) return FAULT_OVERTEMP;
  if (cold_fresh && cold_sensor.sixteenths_c > PD_COLD_LIMIT_SIXTEENTHS_C) return FAULT_COLD_OVERTEMP;
  if (!hot_fresh) return FAULT_HOT_SENSOR;
  return cold_fresh ? FAULT_NONE : FAULT_COLD_SENSOR;
}
static bool start_interlocks_ok(void) {
  fault_code reason = temperature_fault(milliseconds());
  if (reason != FAULT_NONE) {
    fail(reason, reason != FAULT_HOT_SENSOR);
    return false;
  }
  if (!fan_ready() || !gpio_get(PD_STOP_PIN)) { kill(); return false; }
  return true;
}
static void start_output(void) {
  kill(); pd_session_cancel(&session); sleep_ms(2); /* EN low resets OE to zero. */
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC, true); return; }
  if (!pd_ready()) { fail(FAULT_PD, false); return; }
  if (!pd_valid(&settings)) { fail(FAULT_SETTINGS, true); return; }
  if (!start_interlocks_ok()) return;
  output_settings = settings;
  bool temp_mode = settings.mode == PD_MODE_TEMP;
  if (temp_mode && saved_valid) {
    if (output_settings.voltage_mv > saved_settings.voltage_mv) output_settings.voltage_mv = saved_settings.voltage_mv;
    if (output_settings.current_ma > saved_settings.current_ma) output_settings.current_ma = saved_settings.current_ma;
  }
  gpio_put(PD_PERMISSION_PIN, true); sleep_ms(5);
  uint16_t ref = pd_reference_code(output_settings.voltage_mv);
  if (!driver_write_verified(6, TPS_MODE_OFF) || !driver_write_verified(4, TPS_INTERNAL_FB) ||
      !driver_write_verified(0, (uint8_t)ref) || !driver_write_verified(1, (uint8_t)(ref >> 8)) ||
      !program_current(temp_mode ? PD_MIN_MA : output_settings.current_ma) || !driver_write_verified(3, 0x00) ||
      !driver_write_verified(5, TPS_CDC_FAULTS)) { fail(FAULT_BUS, true); return; }
  uint8_t status;
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC, true); return; }
  if (!pd_ready()) { fail(FAULT_PD, false); return; }
  if (!driver_read(7, &status)) { fail(FAULT_BUS, true); return; }
  if (status & TPS_FATAL_STATUS) { fail(FAULT_LOAD, true); return; }
  if (!start_interlocks_ok()) return;
  response = (thermal_response){0};
  if (!temp_mode && !enable_output(true)) { fail(FAULT_BUS, true); return; }
  pd_thermal_reset(&thermal, milliseconds());
  thermal_sampled_at = cold_sensor.sampled_at;
  active = true; fault = FAULT_NONE;
  pd_session_clear(&session); watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = 0;
  watchdog_hw->scratch[STOP_SCRATCH_INDEX] = 0;
  gpio_put(PD_FAULT_LED_PIN, false);
}
static bool stop_output(void) {
  pd_session_cancel(&session);
  if (active && !enable_output(false)) {
    fail(FAULT_BUS, true);
    return false;
  }
  kill();
  return true;
}
static void check_limits(void) {
  limit_mv_sum += measured_mv;
  limit_ma_sum += measured_ma;
  if (++limit_samples < LIMIT_WINDOW_SAMPLES) return;
  /* Compare each window's mean against the limit without rounding. */
  bool excessive = limit_mv_sum > LIMIT_WINDOW_SAMPLES * (output_settings.voltage_mv + 600u) ||
                   limit_ma_sum > LIMIT_WINDOW_SAMPLES * (output_settings.current_ma + 600u);
  limit_samples = 0;
  limit_mv_sum = limit_ma_sum = 0;
  excessive_windows = excessive ? excessive_windows + 1 : 0;
  if (excessive_windows >= 2) fail(FAULT_LIMIT, true);
}
static void update_thermal(uint32_t now) {
  if (cold_sensor.sampled_at == thermal_sampled_at) return;
  thermal_sampled_at = cold_sensor.sampled_at;
  uint16_t ma = pd_thermal_step(&thermal, &output_settings, cold_sensor.sixteenths_c, now);
  if (ma && ma != programmed_ma && !program_current(ma)) { fail(FAULT_BUS, true); return; }
  if (running != (ma != 0)) {
    if (!enable_output(ma != 0)) { fail(FAULT_BUS, true); return; }
    thermal.switched_at = milliseconds(); /* Measure dwell from verified OE transition. */
  }
}
static void check_thermal_response(uint32_t now) {
  uint32_t elapsed = now - response.checked_at;
  response.checked_at = now;
  if (!running || response.verified || measured_ma < RESPONSE_CURRENT_MA ||
      (uint32_t)measured_ma * measured_mv < RESPONSE_POWER_UW) return;
  /* Short low-power intervals do not restart the startup check. */
  response.powered_ms += elapsed;
  if (response.powered_ms < RESPONSE_WINDOW_MS) return;

  int hot_rise = hot_sensor.sixteenths_c - response.hot_start;
  int cold_rise = cold_sensor.sixteenths_c - response.cold_start;
  if (hot_rise < -RESPONSE_TREND_TOLERANCE)
    fail(FAULT_POLARITY_OR_PROBE_SWAP, true);
  else if (hot_rise < RESPONSE_HOT_RISE)
    fail(FAULT_PROBE_DETACHED, true);
  else if (cold_rise > RESPONSE_TREND_TOLERANCE ||
           hot_sensor.sixteenths_c - cold_sensor.sixteenths_c < RESPONSE_MIN_DELTA)
    fail(FAULT_POLARITY_OR_PROBE_SWAP, true);
  else response.verified = true;
}
static void check_output(void) {
  if (!active) return;
  if (!pd_ready()) { fail(FAULT_PD, false); return; }
  if (!gpio_get(PD_DRIVER_FAULT_PIN)) { fail(FAULT_LOAD, true); return; }
  uint32_t now = milliseconds();
  fault_code reason = temperature_fault(now);
  if (reason != FAULT_NONE) { fail(reason, true); return; }
  if (!fan_ready()) { fail(FAULT_FAN, true); return; }
  uint8_t status, mode;
  if (!driver_read(7, &status) || !driver_read(6, &mode)) { fail(FAULT_BUS, true); return; }
  if ((status & TPS_FATAL_STATUS) || mode != (running ? TPS_MODE_ON : TPS_MODE_OFF)) {
    fail(FAULT_LOAD, true); return;
  }
  constant_current = running && (status & 0x40u) != 0;
  if (running) check_limits();
  if (active) check_thermal_response(now);
  if (active && output_settings.mode == PD_MODE_TEMP) update_thermal(now);
}
static bool save_profile(void) {
  if (active || !flash_valid || !pd_valid(&settings)) return false;
  pd_profile record; pd_profile_make(&record, &settings);
  const pd_profile *stored = (const pd_profile *)PD_PROFILE_ADDRESS;
  if (saved_valid && memcmp(&record, stored, sizeof record) == 0) return true;
  kill(); pd_session_cancel(&session); saved_valid = false;
  uint8_t page[FLASH_PAGE_SIZE]; memset(page, 0xFF, sizeof page); memcpy(page, &record, sizeof record);
  /* Core1 is never launched. SDK flash routines execute from RAM and restore
   * XIP; mask all core0 IRQs while flash is unavailable. Refresh before erase. */
  watchdog_update();
  uint32_t interrupts = save_and_disable_interrupts();
  flash_range_erase(PROFILE_OFFSET, FLASH_SECTOR_SIZE);
  flash_range_program(PROFILE_OFFSET, page, sizeof page);
  restore_interrupts(interrupts);
  watchdog_update();
  saved_valid = memcmp(page, stored, sizeof page) == 0 && pd_profile_read(stored, &saved_settings);
  return saved_valid;
}
static void reply(const char *text) { tud_cdc_write_str(text); tud_cdc_write_str("\r\n"); tud_cdc_write_flush(); }
static void status(void) {
  char line[510], hot[128], cold[128]; /* Plus CRLF fits the reserved 512-byte CDC space. */
  uint32_t now = milliseconds();
  pd_temp_json(&hot_sensor, now, "hot", hot, sizeof hot);
  pd_temp_json(&cold_sensor, now, "cold", cold, sizeof cold);
  unsigned target = (unsigned)settings.target_centi_c;
  unsigned demand = active && settings.mode == PD_MODE_TEMP ? (unsigned)thermal.demand_ma : 0u;
  snprintf(line, sizeof line,
    "{\"run\":%u,\"cc\":%u,\"pd\":%u,\"fault\":\"%s\",\"set_mv\":%u,\"limit_ma\":%u,\"approx_mv\":%u,\"approx_ma\":%u,\"input_mv\":%u,\"saved\":%u,\"boot_ready\":1,"
    "\"active\":%u,\"fan_ready\":%u,\"stopped\":%u,\"mode\":\"%s\",\"target_c\":%u.%02u,\"kp\":%u,\"ki\":%u,\"drive_ma\":%u,\"demand_ma\":%u,\"duty_pct\":%u,%s,%s}",
    (unsigned)running, (unsigned)constant_current, (unsigned)pd_ready(), fault_names[fault],
    (unsigned)settings.voltage_mv, (unsigned)settings.current_ma, (unsigned)measured_mv,
    (unsigned)measured_ma, (unsigned)input_mv, (unsigned)saved_valid,
    (unsigned)active, (unsigned)fan_ready(), (unsigned)stop_latched(),
    settings.mode == PD_MODE_TEMP ? "TEMP" : "FIXED", target / 100u, target % 100u,
    (unsigned)settings.kp_ma_per_c, (unsigned)settings.ki_ma_per_c_s,
    running ? (unsigned)programmed_ma : 0u, demand, demand >= PD_MIN_MA ? 100u : demand * 100u / PD_MIN_MA,
    hot, cold);
  reply(line);
}
static void command(const char *line) {
  pd_command c;
  if (!pd_parse_command(line, &c)) { reply("ERR COMMAND_OR_LIMITS"); return; }
  switch (c.kind) {
  case CMD_SET:
    if (active) { reply("ERR STOP_FIRST"); return; }
    pd_set(&settings, c.voltage_mv, c.current_ma); pd_session_cancel(&session); reply("OK SET"); break;
  case CMD_MODE:
    if (active) { reply("ERR STOP_FIRST"); return; }
    settings.mode = c.mode; pd_session_cancel(&session); reply("OK MODE"); break;
  case CMD_TARGET:
    settings.target_centi_c = output_settings.target_centi_c = c.target_centi_c;
    pd_session_cancel(&session); reply("OK TARGET"); break;
  case CMD_GAINS:
    if (active) { reply("ERR STOP_FIRST"); return; }
    settings.kp_ma_per_c = c.kp_ma_per_c; settings.ki_ma_per_c_s = c.ki_ma_per_c_s;
    pd_session_cancel(&session); reply("OK GAINS"); break;
  case CMD_RUN: if (!active) start_output(); reply(active ? "OK RUN" : "ERR RUN_CHECK_STATUS"); break;
  case CMD_STOP: reply(stop_output() ? "OK STOP" : "ERR STOP_BUS"); break;
  case CMD_SAVE:
    if (active) reply("ERR STOP_FIRST");
    else {
      pd_session_cancel(&session);
      bool ok = save_profile(); if (!ok) fail(FAULT_SAVE, true);
      reply(ok ? "OK SAVE" : "ERR SAVE");
    }
    break;
  case CMD_CLEAR:
    kill(); pd_session_clear(&session); watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = 0; fault = FAULT_NONE;
    gpio_put(PD_FAULT_LED_PIN, false); reply("OK CLEAR"); break;
  case CMD_STATUS: status(); break;
  case CMD_BOOT:
    kill(); pd_session_cancel(&session); reply("OK BOOT");
    boot_pending = true; boot_deadline = milliseconds() + 50u; break;
  case CMD_HELP:
    reply("SET <mV> <mA> | MODE FIXED/TEMP | TARGET <C> | GAINS <Kp> <Ki> | SAVE | RUN/START | STOP | STATUS | CLEAR | BOOT"); break;
  default: reply("ERR COMMAND"); break;
  }
}
static void usb_task(void) {
  static char line[64]; static unsigned length; static bool overflow;
  if (program_present && !usb_started) {
    tusb_rhport_init_t init = {.role = TUSB_ROLE_DEVICE, .speed = TUSB_SPEED_FULL};
    usb_started = tusb_init(0, &init); usb_attached = usb_started;
  } else if (usb_started && program_present != usb_attached) {
    if (program_present) tud_connect(); else tud_disconnect();
    usb_attached = program_present;
  }
  if (!program_present) { length = 0; overflow = false; }
  if (!usb_started) return;
  tud_task(); /* USB detach does not change an operating PD output. */
  if (!program_present || !tud_cdc_connected()) { length = 0; overflow = false; return; }
  if (tud_cdc_write_available() < 512u || boot_pending) return;
  unsigned budget = 64;
  while (budget-- && tud_cdc_available()) {
    char ch; tud_cdc_read(&ch, 1);
    if (ch == '\r' || ch == '\n') {
      if (!length && !overflow) continue;
      if (overflow) reply("ERR LINE_TOO_LONG"); else { line[length] = 0; command(line); }
      length = 0; overflow = false; break;
    }
    if (ch >= 'a' && ch <= 'z') ch = (char)(ch - 'a' + 'A');
    if (ch < ' ' && ch != '\t') { overflow = true; continue; }
    if (length < sizeof line - 1) line[length++] = ch; else overflow = true;
  }
}
static bool poll_power(void) {
  measurement_ok = measure();
  if (!measurement_ok && !session.safety_latched) fail(FAULT_ADC, true);
  uint32_t now = milliseconds();
  bool ready = pd_ready();
  bool auto_start = pd_session_tick(&session, ready, saved_valid, now);
  check_stop(now);
  update_fan(now, ready && now - session.ready_since >= PD_SESSION_QUALIFY_MS);
  check_output();
  return auto_start;
}
static void check_saved_profile(bool eligible) {
  if (!eligible || !session.pending || !fan_ready() || stop_latched() || !gpio_get(PD_STOP_PIN)) return;
  fault_code reason = temperature_fault(milliseconds());
  if (reason == FAULT_HOT_SENSOR || reason == FAULT_COLD_SENSOR) return;
  settings = saved_settings;
  start_output();
}
int main(void) {
  gpio_init_safe(); kill();
  pd_onewire_init(PD_HOT_SENSOR_PIN); pd_onewire_init(PD_COLD_SENSOR_PIN);
  pd_temp_init(&hot_sensor, PD_HOT_SENSOR_PIN, milliseconds());
  pd_temp_init(&cold_sensor, PD_COLD_SENSOR_PIN, milliseconds());
  fault = restore_fault(watchdog_enable_caused_reboot());
  watchdog_enable(500, false);
  flash_valid = flash_identify(); pd_usb_identity_init();
  pd_defaults(&settings);
  saved_valid = flash_valid && pd_profile_read((const pd_profile *)PD_PROFILE_ADDRESS, &saved_settings);
  if (saved_valid) settings = saved_settings;
  pd_session_init(&session, saved_valid, fault != FAULT_NONE);
  if (fault) gpio_put(PD_FAULT_LED_PIN, true);
  while (1) {
    bool auto_start = poll_power();
    usb_task();
    if (boot_pending && (int32_t)(milliseconds() - boot_deadline) >= 0) {
      kill(); watchdog_disable(); reset_usb_boot(0, 0); /* No ROM activity GPIO. */
    }
    if (!boot_pending) {
      check_saved_profile(auto_start);
      pd_temp_tick(&hot_sensor, &pd_onewire_bus, milliseconds());
      pd_temp_tick(&cold_sensor, &pd_onewire_bus, milliseconds());
    }
    watchdog_update(); sleep_ms(10);
  }
}
