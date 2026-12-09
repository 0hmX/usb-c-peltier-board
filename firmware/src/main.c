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
#define LEGACY_STOP_SCRATCH_INDEX 3u
#define LEGACY_STOP_TAG 0x53544F50u
#define INTERLOCK_DEBOUNCE_MS 25u
#define FAN_WINDOW_MS 500u
#define FAN_READY_WINDOWS 4u
#define FAN_MIN_RPM 600u
#define FAN_MAX_RPM 4400u
#define FAN_PULSES_PER_REV 2u
#define FAN_GLITCH_US 2000u
#define RESPONSE_INVERSION_UJ 20000000u
#define RESPONSE_COLLAPSE_UJ 80000000u
#define RESPONSE_WINDOW_UJ 400000000u
#define RESPONSE_MIN_WINDOW_MS 8000u
#define LIMIT_WINDOW_SAMPLES 4u
#define I2C_TIMEOUT_US 10000u
#define PROFILE_OFFSET (PD_PROFILE_ADDRESS - XIP_BASE)
#define SAFETY_OFFSET (PROFILE_OFFSET - 2 * FLASH_SECTOR_SIZE)
#ifndef FLASH_VIEW
#define FLASH_VIEW(offset) ((const uint8_t *)(XIP_BASE + (offset)))
#endif
_Static_assert(PICO_FLASH_SIZE_BYTES == 16u * 1024u * 1024u, "W25Q128JVSIQ is 16 MiB");
_Static_assert(PROFILE_OFFSET + FLASH_SECTOR_SIZE == PICO_FLASH_SIZE_BYTES, "Profile reserves the final sector");

/* Keep retained fault codes stable across firmware updates. */
typedef enum {
  FAULT_NONE = 0, FAULT_ADC = 1, FAULT_PD = 2, FAULT_SETTINGS = 3, FAULT_BUS = 4,
  FAULT_LOAD = 5, FAULT_LIMIT = 6, FAULT_SAVE = 7, FAULT_OVERTEMP = 8,
  FAULT_HOT_SENSOR = 9, FAULT_RESET = 10, FAULT_COLD_SENSOR = 11,
  FAULT_COLD_OVERTEMP = 12, FAULT_POLARITY_OR_PROBE_SWAP = 13,
  FAULT_PROBE_DETACHED = 14, FAULT_FAN = 15, FAULT_STOP = 16,
  FAULT_INTERLOCK = 17, FAULT_COLD_FLOOR = 18
} fault_code;
static const char *const fault_names[] = {
  [FAULT_NONE] = "NONE", [FAULT_ADC] = "ADC", [FAULT_PD] = "PD",
  [FAULT_SETTINGS] = "SETTINGS", [FAULT_BUS] = "BUS", [FAULT_LOAD] = "LOAD",
  [FAULT_LIMIT] = "LIMIT", [FAULT_SAVE] = "SAVE", [FAULT_OVERTEMP] = "OVERTEMP",
  [FAULT_HOT_SENSOR] = "HOT_SENSOR", [FAULT_RESET] = "RESET_OR_PROTECTION",
  [FAULT_COLD_SENSOR] = "COLD_SENSOR", [FAULT_COLD_OVERTEMP] = "COLD_OVERTEMP",
  [FAULT_POLARITY_OR_PROBE_SWAP] = "POLARITY_OR_PROBE_SWAP",
  [FAULT_PROBE_DETACHED] = "PROBE_DETACHED", [FAULT_FAN] = "FAN_FAULT",
  [FAULT_STOP] = "STOP", [FAULT_INTERLOCK] = "INTERLOCK_OPEN", [FAULT_COLD_FLOOR] = "COLD_FLOOR"
};

typedef struct {
  uint64_t energy_uj;
  uint32_t checked_at, started_at, hot_sampled_at, cold_sampled_at, previous_mw;
  int16_t hot_start, cold_start;
} thermal_response;

static thermal_response response;
static volatile uint32_t tach_pulses, tach_raw_edges, tach_last_us;
static volatile bool interlock_interrupted;
static struct {
  uint32_t sampled_at, sampled_pulses, sampled_raw_edges;
  unsigned good_windows;
  bool sampling;
} fan;
static uint32_t interlock_open_since;
static bool interlock_was_open, interlock_cut_output;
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
        record.code > FAULT_NONE && record.code < count_of(fault_names) && record.inverse_code == ~record.code) {
      journal.record = record;
      journal.offset = offset;
    }
  }
}
static bool write_flash_page(uint32_t offset, const void *record, size_t size, bool erase) {
  uint8_t page[FLASH_PAGE_SIZE];
  memset(page, 0xFF, sizeof page);
  memcpy(page, record, size);
  /* Only core 0 is active. Prevent IRQ flash access while XIP is suspended. */
  watchdog_update();
  uint32_t interrupts = save_and_disable_interrupts();
  if (erase) flash_range_erase(offset, FLASH_SECTOR_SIZE);
  flash_range_program(offset, page, sizeof page);
  restore_interrupts(interrupts);
  watchdog_update();
  return memcmp(page, FLASH_VIEW(offset), sizeof page) == 0;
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
  kill();
  if (protective) {
    watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | reason;
    if (!retain_fault(reason)) reason = FAULT_SAVE;
  }
  if (protective || !session.safety_latched) fault = reason;
  pd_session_fault(&session, protective);
  gpio_put(PD_FAULT_LED_PIN, true);
}
static fault_code scratch_fault(bool watchdog_reset) {
  uint32_t retained = watchdog_hw->scratch[FAULT_SCRATCH_INDEX];
  if ((retained & FAULT_TAG_MASK) == FAULT_TAG) {
    uint32_t code = retained & ~FAULT_TAG_MASK;
    return code > FAULT_NONE && code < count_of(fault_names) ? (fault_code)code : FAULT_RESET;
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
  if (journal.record.code) return (fault_code)journal.record.code;
  if (journal.used || watchdog_reset)
    return retain_fault(FAULT_RESET) ? FAULT_RESET : FAULT_SAVE;
  return FAULT_NONE;
}
static void restore_session(bool watchdog_reset) {
  fault = restore_fault(watchdog_reset);
  pd_session_init(&session, saved_valid, fault != FAULT_NONE);
  gpio_put(PD_FAULT_LED_PIN, fault != FAULT_NONE);
}
void isr_hardfault(void) {
  kill();
  watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = FAULT_TAG | scratch_fault(true);
  while (1) tight_loop_contents();
}
static void safety_edge(unsigned pin, uint32_t events) {
  if (pin == PD_INTERLOCK_PIN && (events & GPIO_IRQ_EDGE_RISE)) {
    interlock_interrupted |= gpio_get(PD_PERMISSION_PIN);
    gpio_put(PD_PERMISSION_PIN, false);
  } else if (pin == PD_FAN_TACH_PIN && (events & GPIO_IRQ_EDGE_FALL)) {
    uint32_t now = time_us_32();
    if (!tach_raw_edges || now - tach_last_us >= FAN_GLITCH_US) ++tach_pulses;
    tach_last_us = now;
    ++tach_raw_edges;
  }
}
static void gpio_init_safe(void) {
  const unsigned outputs[] = {PD_PERMISSION_PIN, PD_RUN_LED_PIN, PD_FAULT_LED_PIN};
  for (unsigned i = 0; i < count_of(outputs); ++i) {
    gpio_init(outputs[i]); gpio_put(outputs[i], false); gpio_set_dir(outputs[i], GPIO_OUT);
  }
  gpio_init(PD_DRIVER_FAULT_PIN); gpio_set_dir(PD_DRIVER_FAULT_PIN, GPIO_IN); gpio_pull_up(PD_DRIVER_FAULT_PIN);
  gpio_init(PD_PD_FAULT_PIN); gpio_set_dir(PD_PD_FAULT_PIN, GPIO_IN); gpio_disable_pulls(PD_PD_FAULT_PIN);
  gpio_init(PD_FAN_TACH_PIN); gpio_set_dir(PD_FAN_TACH_PIN, GPIO_IN); gpio_disable_pulls(PD_FAN_TACH_PIN);
  gpio_set_irq_enabled_with_callback(PD_FAN_TACH_PIN, GPIO_IRQ_EDGE_FALL, true, safety_edge);
  gpio_init(PD_INTERLOCK_PIN); gpio_set_dir(PD_INTERLOCK_PIN, GPIO_IN); gpio_pull_up(PD_INTERLOCK_PIN);
  gpio_set_irq_enabled(PD_INTERLOCK_PIN, GPIO_IRQ_EDGE_RISE, true);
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
  uint32_t interrupts = save_and_disable_interrupts();
  uint32_t pulses = tach_pulses, raw_edges = tach_raw_edges;
  restore_interrupts(interrupts);
  if (!qualified || !fan.sampling) {
    fan.sampling = qualified;
    fan.good_windows = 0;
  } else {
    uint32_t elapsed = now - fan.sampled_at;
    if (elapsed < FAN_WINDOW_MS) return;
    /* One edge of quantization tolerance at either window boundary. */
    uint32_t min_pulses = FAN_MIN_RPM * FAN_PULSES_PER_REV * elapsed / 60000u;
    uint32_t max_pulses = (FAN_MAX_RPM * FAN_PULSES_PER_REV * elapsed + 59999u) / 60000u;
    if (pulses - fan.sampled_pulses < min_pulses || raw_edges - fan.sampled_raw_edges > max_pulses)
      fan.good_windows = 0;
    else if (!fan_ready()) ++fan.good_windows;
  }
  fan.sampled_at = now;
  fan.sampled_pulses = pulses;
  fan.sampled_raw_edges = raw_edges;
}
static bool interlock_open(void) { return gpio_get(PD_INTERLOCK_PIN); }
static bool stopped(void) {
  return interlock_open() || fault == FAULT_STOP || fault == FAULT_INTERLOCK;
}
static bool check_interlock(uint32_t now) {
  uint32_t interrupts = save_and_disable_interrupts();
  bool open = interlock_open();
  interlock_cut_output |= interlock_interrupted;
  interlock_interrupted = false;
  restore_interrupts(interrupts);
  if (open) {
    interlock_cut_output |= active || gpio_get(PD_PERMISSION_PIN);
    kill();
    pd_session_cancel(&session);
    if (!interlock_was_open) interlock_open_since = now;
  }
  interlock_was_open = open;
  /* Debounce a sustained open. A shorter pulse that cut permission still
   * requires rearm, since EN and the converter registers were reset. */
  bool tripped = open ? now - interlock_open_since >= INTERLOCK_DEBOUNCE_MS : interlock_cut_output;
  if (tripped && fault != FAULT_INTERLOCK && fault != FAULT_SAVE) fail(FAULT_INTERLOCK, true);
  if (tripped) interlock_cut_output = false;
  return open || tripped;
}
static bool release_permission(void) {
  uint32_t interrupts = save_and_disable_interrupts();
  bool closed = !interlock_open() && !interlock_interrupted;
  if (closed) gpio_put(PD_PERMISSION_PIN, true);
  restore_interrupts(interrupts);
  return closed;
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
  if (enable) {
    uint32_t now = milliseconds();
    response = (thermal_response){.checked_at = now, .started_at = now, .hot_sampled_at = hot_sensor.sampled_at,
      .cold_sampled_at = cold_sensor.sampled_at, .hot_start = hot_sensor.sixteenths_c,
      .cold_start = cold_sensor.sixteenths_c};
  }
  constant_current = false;
  limit_samples = excessive_windows = 0;
  limit_mv_sum = limit_ma_sum = 0;
  gpio_put(PD_RUN_LED_PIN, enable);
  return true;
}
static fault_code temperature_fault(uint32_t now, const pd_settings *limits) {
  bool hot_fresh = pd_temp_fresh(&hot_sensor, now);
  bool cold_fresh = pd_temp_fresh(&cold_sensor, now);
  if (hot_fresh && hot_sensor.sixteenths_c > PD_HOT_LIMIT_SIXTEENTHS_C) return FAULT_OVERTEMP;
  if (cold_fresh && cold_sensor.sixteenths_c > PD_COLD_LIMIT_SIXTEENTHS_C) return FAULT_COLD_OVERTEMP;
  if (!hot_fresh) return FAULT_HOT_SENSOR;
  if (!cold_fresh) return FAULT_COLD_SENSOR;
  if (limits->mode == PD_MODE_FIXED && !(limits->allow_subambient && saved_valid && saved_settings.allow_subambient) &&
      cold_sensor.sixteenths_c < PD_COLD_FLOOR_SIXTEENTHS_C) return FAULT_COLD_FLOOR;
  return FAULT_NONE;
}
static bool waiting_for_probe(fault_code reason) {
  return (reason == FAULT_HOT_SENSOR && hot_sensor.failures < 2) ||
         (reason == FAULT_COLD_SENSOR && cold_sensor.failures < 2);
}
static bool start_interlocks_ok(void) {
  if (check_interlock(milliseconds())) return false;
  fault_code reason = temperature_fault(milliseconds(), &settings);
  if (reason != FAULT_NONE) {
    fail(reason, !waiting_for_probe(reason));
    return false;
  }
  if (!fan_ready()) { kill(); return false; }
  return true;
}
static void start_output(bool manual) {
  if ((!manual && session.safety_latched) || check_interlock(milliseconds())) return;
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
  /* Commit a reboot inhibit before EN can rise. On a sudden power cut
   * there may be no time to write the final STOP/fault reason. */
  if (!retain_fault(FAULT_RESET)) { fail(FAULT_SAVE, true); return; }
  if (!release_permission()) { check_interlock(milliseconds()); return; }
  sleep_ms(5);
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
  if (!temp_mode && !enable_output(true)) { fail(FAULT_BUS, true); return; }
  if (check_interlock(milliseconds())) return;
  pd_thermal_reset(&thermal, milliseconds());
  thermal_sampled_at = cold_sensor.sampled_at;
  active = true; fault = FAULT_NONE;
  pd_session_clear(&session); watchdog_hw->scratch[FAULT_SCRATCH_INDEX] = 0;
  watchdog_hw->scratch[LEGACY_STOP_SCRATCH_INDEX] = 0;
  gpio_put(PD_FAULT_LED_PIN, false);
}
static bool stop_output(void) {
  pd_session_cancel(&session);
  if (active && !enable_output(false)) {
    fail(FAULT_BUS, true);
    return false;
  }
  if (!session.safety_latched) fail(FAULT_STOP, true);
  return fault != FAULT_SAVE;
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
  if (!running) return;
  uint32_t power_uw = (uint32_t)measured_ma * measured_mv;
  response.energy_uj += (uint64_t)power_uw * (now - response.checked_at) / 1000u;
  response.checked_at = now;
  if (response.hot_sampled_at == hot_sensor.sampled_at || response.cold_sampled_at == cold_sensor.sampled_at) return;
  response.hot_sampled_at = hot_sensor.sampled_at;
  response.cold_sampled_at = cold_sensor.sampled_at;
  int hot_rise = hot_sensor.sixteenths_c - response.hot_start;
  int cold_rise = cold_sensor.sixteenths_c - response.cold_start;
  /* A warm object can heat COLD. Require an opposing HOT trend too. */
  if (response.energy_uj >= RESPONSE_INVERSION_UJ && hot_rise <= -2 * 16 && cold_rise >= 2 * 16) {
    fail(FAULT_POLARITY_OR_PROBE_SWAP, true);
    return;
  }
  if (response.energy_uj < RESPONSE_COLLAPSE_UJ) return;
  uint32_t elapsed = now - response.started_at;
  if (!elapsed) return;
  uint32_t average_mw = (uint32_t)(response.energy_uj / elapsed);
  int initial_gap = response.hot_start - response.cold_start;
  bool warm_start = !response.previous_mw && initial_gap > 3 * 16;
  uint32_t power_mw = power_uw / 1000u;
  bool sustained_drive = average_mw + average_mw / 8 >= response.previous_mw &&
                         power_mw + power_mw / 8 >= average_mw;
  /* Ignore initial fan cooldown from a warm restart and drops in drive.
   * A collapse at sustained drive reduces separation as HOT falls. */
  if (!warm_start && sustained_drive && hot_rise <= -4 * 16 &&
      hot_rise - cold_rise <= -2 * 16 && cold_rise <= 16) {
    fail(FAULT_PROBE_DETACHED, true);
    return;
  }
  if (response.energy_uj < RESPONSE_WINDOW_UJ || elapsed < RESPONSE_MIN_WINDOW_MS) return;
  bool increased_drive = response.previous_mw && average_mw > response.previous_mw + 4000u &&
                         average_mw > response.previous_mw + response.previous_mw / 3;
  bool flat_hot = hot_rise >= -4 && hot_rise <= 4;
  /* Steady HOT with a cooling plate is normal once the heatsink has
   * warmed. Look for that combination during startup or a power increase. */
  bool cold_start = !response.previous_mw && initial_gap <= 3 * 16;
  if (flat_hot && cold_rise <= -3 * 16 && initial_gap >= -3 * 16 && (cold_start || increased_drive)) {
    fail(FAULT_PROBE_DETACHED, true);
    return;
  }
  response.previous_mw = average_mw;
  response.hot_start = hot_sensor.sixteenths_c;
  response.cold_start = cold_sensor.sixteenths_c;
  response.started_at = now;
  response.energy_uj = 0;
}
static void check_output(void) {
  if (!active || check_interlock(milliseconds())) return;
  if (!pd_ready()) { fail(FAULT_PD, true); return; }
  if (!gpio_get(PD_DRIVER_FAULT_PIN)) { fail(FAULT_LOAD, true); return; }
  uint32_t now = milliseconds();
  fault_code reason = temperature_fault(now, &output_settings);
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
  const void *stored = FLASH_VIEW(PROFILE_OFFSET);
  if (saved_valid && memcmp(&record, stored, sizeof record) == 0) return true;
  kill(); pd_session_cancel(&session);
  saved_valid = write_flash_page(PROFILE_OFFSET, &record, sizeof record, true) &&
                pd_profile_read(stored, &saved_settings);
  return saved_valid;
}
static void reply(const char *text) { tud_cdc_write_str(text); tud_cdc_write_str("\r\n"); tud_cdc_write_flush(); }
static void status(void) {
  char line[510]; /* Plus CRLF fits the reserved 512-byte CDC space. */
  char hot[96], cold[96]; /* Each probe object needs at most 85 bytes including NUL. */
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
    (unsigned)active, (unsigned)fan_ready(), (unsigned)stopped(),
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
    settings.target_centi_c = output_settings.target_centi_c =
      c.target_centi_c < PD_TARGET_MIN_CC ? PD_TARGET_MIN_CC : c.target_centi_c;
    pd_session_cancel(&session);
    if (c.target_centi_c < PD_TARGET_MIN_CC) {
      char message[32];
      snprintf(message, sizeof message, "OK TARGET CLAMPED %d.%02d", PD_TARGET_MIN_CC / 100, PD_TARGET_MIN_CC % 100);
      reply(message);
    } else reply("OK TARGET");
    break;
  case CMD_ALLOW_SUBAMBIENT:
    if (active) { reply("ERR STOP_FIRST"); return; }
    settings.allow_subambient = c.allow_subambient;
    pd_session_cancel(&session); reply("OK ALLOW-SUBAMBIENT"); break;
  case CMD_GAINS:
    if (active) { reply("ERR STOP_FIRST"); return; }
    settings.kp_ma_per_c = c.kp_ma_per_c; settings.ki_ma_per_c_s = c.ki_ma_per_c_s;
    pd_session_cancel(&session); reply("OK GAINS"); break;
  case CMD_RUN:
    if (check_interlock(milliseconds())) { reply("ERR RUN_CHECK_STATUS"); break; }
    if (!active) start_output(true);
    reply(active ? "OK RUN" : "ERR RUN_CHECK_STATUS"); break;
  case CMD_STOP:
    reply(stop_output() ? "OK STOP" : fault == FAULT_SAVE ? "ERR STOP_FLASH" : "ERR STOP_BUS"); break;
  case CMD_SAVE:
    if (active) reply("ERR STOP_FIRST");
    else {
      pd_session_cancel(&session);
      bool ok = save_profile(); if (!ok) fail(FAULT_SAVE, true);
      reply(ok ? "OK SAVE" : "ERR SAVE");
    }
    break;
  case CMD_CLEAR:
    if (active) { reply("ERR STOP_FIRST"); break; }
    if (session.safety_latched || check_interlock(milliseconds())) { reply("ERR RUN_REQUIRED"); break; }
    pd_session_cancel(&session); fault = FAULT_NONE;
    gpio_put(PD_FAULT_LED_PIN, false); reply("OK CLEAR"); break;
  case CMD_STATUS: status(); break;
  case CMD_BOOT:
    kill(); pd_session_cancel(&session); reply("OK BOOT");
    boot_pending = true; boot_deadline = milliseconds() + 50u; break;
  case CMD_HELP:
    reply("SET <mV> <mA> | MODE FIXED/TEMP | TARGET <C> | GAINS <Kp> <Ki> | ALLOW-SUBAMBIENT ON/OFF | SAVE | RUN/START | STOP | STATUS | CLEAR | BOOT"); break;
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
  uint32_t now = milliseconds();
  bool interlocked = check_interlock(now);
  measurement_ok = measure();
  if (!measurement_ok && !session.safety_latched) fail(FAULT_ADC, true);
  bool ready = pd_ready();
  bool auto_start = pd_session_tick(&session, ready, saved_valid, now);
  if (interlocked) pd_session_cancel(&session);
  update_fan(now, ready && now - session.ready_since >= PD_SESSION_QUALIFY_MS);
  check_output();
  return auto_start && !interlocked;
}
static void check_saved_profile(bool eligible) {
  if (!eligible || !session.pending || !fan_ready() || interlock_open()) return;
  fault_code reason = temperature_fault(milliseconds(), &saved_settings);
  if (waiting_for_probe(reason)) return;
  settings = saved_settings;
  start_output(false);
}
int main(void) {
  gpio_init_safe(); kill();
  pd_onewire_init(PD_HOT_SENSOR_PIN); pd_onewire_init(PD_COLD_SENSOR_PIN);
  pd_temp_init(&hot_sensor, PD_HOT_SENSOR_PIN, milliseconds());
  pd_temp_init(&cold_sensor, PD_COLD_SENSOR_PIN, milliseconds());
  bool watchdog_reset = watchdog_enable_caused_reboot();
  watchdog_enable(500, false);
  flash_valid = flash_identify(); pd_usb_identity_init();
  pd_defaults(&settings);
  saved_valid = flash_valid && pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &saved_settings);
  if (saved_valid) settings = saved_settings;
  restore_session(watchdog_reset);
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
