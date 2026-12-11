#include "pico/stdlib.h"
#include "pico/bootrom.h"
#include "pico/flash.h"
#include "pico/multicore.h"
#include "hardware/adc.h"
#include "hardware/i2c.h"
#include "hardware/flash.h"
#include "hardware/watchdog.h"
#include "hardware/structs/adc.h"

#include "hardware/sync.h"
#include "tusb.h"
#include "command.h"
#include "pd_user.h"
#include "pd_sink.h"
#include "profile.h"
#include "session.h"
#include "usb_identity.h"
#include "temperature.h"
#include "thermal_control.h"
#include "tusb_config.h"
#include <stdarg.h>
#include <stdatomic.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>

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
/* TI's internal discharge pulls VOUT below 0.8 V. Allow ADC and divider error. */
#define BRIDGE_SAFE_MV 900u
#define DISCHARGE_LOW_MS 100u
#define DISCHARGE_TIMEOUT_MS 750u
#define BRIDGE_SAMPLE_GAP_MS 50u
#define BRIDGE_GATE_SETTLE_MS 20u
#define LIMIT_WINDOW_SAMPLES 4u
#define I2C_TIMEOUT_US 10000u
#define MIN_TEC_BUDGET_UW 5000000u
#define FULL_TEC_BUDGET_UW 70000000u /* 100 W charger leaves 72.3 W; 90 W charger leaves 64.8 W. */
#define CORE0_STALL_MS 2000u
#define FLASH_LOCKOUT_MS 25u
#define PROFILE_OFFSET (PD_PROFILE_ADDRESS - XIP_BASE)
#define PROFILE_ALT_OFFSET (PROFILE_OFFSET - FLASH_SECTOR_SIZE)
#ifndef FLASH_VIEW
#define FLASH_VIEW(offset) ((const uint8_t *)(XIP_BASE + (offset)))
#endif
_Static_assert(PICO_FLASH_SIZE_BYTES == 16u * 1024u * 1024u, "W25Q128JVSIQ is 16 MiB");
_Static_assert(PROFILE_OFFSET + FLASH_SECTOR_SIZE == PICO_FLASH_SIZE_BYTES, "Profile reserves the final sector");
typedef struct {
  pd_profile profile;
  uint32_t generation, inverse_generation;
} stored_profile;
_Static_assert(sizeof(stored_profile) <= FLASH_PAGE_SIZE, "Profile fits one flash page");

typedef enum {
  FAULT_NONE, FAULT_ADC, FAULT_PD, FAULT_SETTINGS, FAULT_BUS, FAULT_LOAD,
  FAULT_LIMIT, FAULT_SAVE, FAULT_OVERTEMP, FAULT_HOT_SENSOR, FAULT_COLD_SENSOR,
  FAULT_COLD_OVERTEMP, FAULT_FAN, FAULT_STOP, FAULT_DRIVER_EN,
  FAULT_OUTPUT_LOST, FAULT_OUTPUT_PRESENT, FAULT_INPUT_EFUSE, FAULT_CORE0_STALL,
  FAULT_CHARGER_WEAK, FAULT_FAN_VOLTAGE
} fault_code;
static const char *const fault_names[] = {
  [FAULT_NONE] = "NONE", [FAULT_ADC] = "ADC", [FAULT_PD] = "PD",
  [FAULT_SETTINGS] = "SETTINGS", [FAULT_BUS] = "BUS", [FAULT_LOAD] = "LOAD",
  [FAULT_LIMIT] = "LIMIT", [FAULT_SAVE] = "SAVE", [FAULT_OVERTEMP] = "OVERTEMP",
  [FAULT_HOT_SENSOR] = "HOT_SENSOR", [FAULT_COLD_SENSOR] = "COLD_SENSOR",
  [FAULT_COLD_OVERTEMP] = "COLD_OVERTEMP", [FAULT_FAN] = "FAN_FAULT",
  [FAULT_STOP] = "STOP",
  [FAULT_DRIVER_EN] = "DRIVER_EN_SENSE", [FAULT_OUTPUT_LOST] = "OUTPUT_LOST",
  [FAULT_OUTPUT_PRESENT] = "OUTPUT_PRESENT", [FAULT_INPUT_EFUSE] = "INPUT_EFUSE",
  [FAULT_CORE0_STALL] = "CORE0_STALL", [FAULT_CHARGER_WEAK] = "CHARGER_WEAK",
  [FAULT_FAN_VOLTAGE] = "FAN_VOLTAGE"
};

static volatile uint32_t tach_pulses, tach_raw_edges, tach_fall_us, tach_rise_us, tach_gaps, tach_pulse_us;
static volatile bool tach_has_fall, tach_has_rise, tach_valid_fall, tach_has_pulse;
static volatile uint32_t tach_min_period_us, tach_max_period_us, tach_min_phase_us;
static struct {
  uint32_t sampled_at, sampled_pulses, sampled_raw_edges, sampled_gaps;
  unsigned good_windows;
  bool sampling;
} fan;
static pd_settings settings, saved_settings, output_settings;
static uint32_t saved_offset, saved_generation;
static pd_session session;
static pd_power power;
static pd_temperature hot_sensor, cold_sensor;
static pd_thermal_control thermal;
static bool active, running, constant_current, measurement_ok, saved_valid, flash_valid;
static uint16_t measured_mv, measured_ma, input_mv, program_mv, programmed_ma, programmed_ref;
static uint16_t settling_ref;
static uint32_t load_mohm;
static uint32_t ref_changed_at;
static uint32_t thermal_sampled_at, ramp_at, ramp_ma_ms;
static struct {
  enum { BRIDGE_DRIVE, BRIDGE_GATES_OFF, BRIDGE_DIRECTION_SET, BRIDGE_GATES_ON } phase;
  uint32_t phase_at;
} bridge;
static struct {
  uint32_t started_at, sampled_at, low_since;
  bool active, low_seen;
} discharge;
static uint32_t permission_changed_at, output_changed_at, output_checked_at, output_bad_ms, output_last_bad_at;
static bool permission, pd_qualified, input_fault_seen;
static uint32_t limit_mv_sum, limit_ma_sum;
static uint8_t limit_samples, excessive_windows;
static fault_code fault;
static uint32_t boot_deadline;
static bool boot_pending;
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
  gpio_put(PD_BRIDGE_EN_PIN, false);
  gpio_put(PD_RUN_LED_PIN, false);
  running = constant_current = discharge.active = false;
  bridge.phase = BRIDGE_DRIVE;
}
static void kill(void) {
  disable_output();
  active = false;
}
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
} flash_write;
static void program_flash(void *context) {
  const flash_write *write = context;
  flash_range_erase(write->offset, FLASH_SECTOR_SIZE);
  flash_range_program(write->offset, write->page, FLASH_PAGE_SIZE);
}
static bool write_flash_page(uint32_t offset, const void *record, size_t size) {
  uint8_t page[FLASH_PAGE_SIZE];
  memset(page, 0xFF, sizeof page);
  memcpy(page, record, size);
  flash_write write = {.offset = offset, .page = page};
  watchdog_update();
  int result = flash_safe_execute(program_flash, &write, FLASH_LOCKOUT_MS);
  /* Keep prior fan qualification only until the first complete window. */
  uint32_t interrupts = save_and_disable_interrupts();
  restart_tach_window();
  restore_interrupts(interrupts);
  watchdog_update();
  return result == 0 && memcmp(page, FLASH_VIEW(offset), sizeof page) == 0;
}
void isr_hardfault(void) {
  if (get_core_num() == 1) kill();
  while (1) tight_loop_contents();
}
static void safety_edge(unsigned pin, uint32_t events) {
  if (pin != PD_FAN_TACH_PIN) return;
  uint32_t now = time_us_32();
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
static void gpio_init_safe(void) {
  const unsigned outputs[] = {PD_PERMISSION_PIN, PD_RUN_LED_PIN, PD_FAULT_LED_PIN, PD_TEC_DIR_PIN, PD_BRIDGE_EN_PIN};
  for (unsigned i = 0; i < count_of(outputs); ++i) {
    gpio_init(outputs[i]); gpio_put(outputs[i], false); gpio_set_dir(outputs[i], GPIO_OUT);
  }
  gpio_init(PD_DRIVER_FAULT_PIN); gpio_set_dir(PD_DRIVER_FAULT_PIN, GPIO_IN); gpio_pull_up(PD_DRIVER_FAULT_PIN);
  gpio_init(PD_FAN_TACH_PIN); gpio_set_dir(PD_FAN_TACH_PIN, GPIO_IN); gpio_disable_pulls(PD_FAN_TACH_PIN);
  gpio_set_irq_enabled_with_callback(PD_FAN_TACH_PIN, GPIO_IRQ_EDGE_FALL | GPIO_IRQ_EDGE_RISE, true, safety_edge);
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
static uint32_t input_budget(void) {
  pd_offer loaded = power.contract;
  if (input_mv < loaded.mv) loaded.mv = input_mv;
  return pd_tec_budget_uw(&settings, loaded);
}
static bool fan_needs_voltage(void) {
  return settings.limits.fan_mode != PD_FAN_OFF && pd_check_enabled(&settings, PD_CHECK_FAN_VOLTAGE);
}
static fault_code pd_fault(void) {
  if (power.contract.mv <= 5000 || (measurement_ok && input_budget() < MIN_TEC_BUDGET_UW))
    return FAULT_CHARGER_WEAK;
  if (fan_needs_voltage() && power.contract.mv < PD_FAN_MIN_MV) return FAULT_FAN_VOLTAGE;
  if (!measurement_ok || (pd_check_enabled(&settings, PD_CHECK_PD_WINDOW) &&
      (input_mv < settings.runtime.pd_min_mv || input_mv > settings.runtime.pd_max_mv ||
       input_mv * 10u < power.contract.mv * 9u || input_mv * 10u > power.contract.mv * 11u))) return FAULT_PD;
  return FAULT_NONE;
}
static bool pd_ready(void) { return pd_fault() == FAULT_NONE; }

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
  uint16_t safe_ma = pd_input_current_limit(&output_settings, input_budget(), pd_reference_mv(ceiling_ref));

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
  return true;
}
/* OE=0 with EN high activates DISCHG. EN low resets the converter, including DISCHG. */
static bool stop_drive(void) {
  if (discharge.active) return true;
  if (!permission) {
    disable_output();
    return true;
  }
  if (!enable_output(false)) {
    disable_output();
    return false;
  }
  gpio_put(PD_RUN_LED_PIN, false);
  discharge.started_at = discharge.sampled_at = milliseconds();
  discharge.low_seen = false;
  discharge.active = true;
  return true;
}
static bool fault_latched(void) { return fault != FAULT_NONE && fault != FAULT_STOP; }
static void fail(fault_code reason) {
  if (!fault_latched()) fault = reason;
  active = false;
  /* A fault isolates the load immediately. Discharge the rail only if OE reads back off. */
  gpio_put(PD_BRIDGE_EN_PIN, false);
  (void)stop_drive();
  gpio_put(PD_FAULT_LED_PIN, true);
}
static void check_discharge(uint32_t now) {
  if (readback_fault(true) != FAULT_NONE) {
    fail(FAULT_DRIVER_EN);
    disable_output();
    return;
  }
  if (now - discharge.started_at >= DISCHARGE_TIMEOUT_MS) {
    fail(FAULT_OUTPUT_PRESENT);
    disable_output();
    return;
  }
  if (now - discharge.sampled_at > BRIDGE_SAMPLE_GAP_MS) discharge.low_seen = false;
  discharge.sampled_at = now;
  if (!measurement_ok || measured_mv > BRIDGE_SAFE_MV) {
    discharge.low_seen = false;
    return;
  }
  if (!discharge.low_seen) {
    discharge.low_seen = true;
    discharge.low_since = now;
  }
  if (now - discharge.low_since >= DISCHARGE_LOW_MS) disable_output();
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
  return FAULT_NONE;
}
static void configure_probes(void) {
  hot_sensor.max_age_ms = cold_sensor.max_age_ms = settings.runtime.probe_age_ms;
  hot_sensor.failure_limit = cold_sensor.failure_limit = (uint8_t)settings.runtime.probe_failures;
}
static bool output_present(void) {
  if (!pd_check_enabled(&settings, PD_CHECK_OUTPUT_PRESENT)) return false;
  unsigned off_mv = BRIDGE_SAFE_MV;
  uint32_t now = milliseconds();
  if (pd_temp_fresh(&hot_sensor, now) && pd_temp_fresh(&cold_sensor, now)) {
    /* The unpowered TEC can generate voltage from its temperature gradient.
     * Allow up to 80 mV/K with the intended single-stage module. */
    int delta = hot_sensor.sixteenths_c - cold_sensor.sixteenths_c;
    off_mv += (unsigned)(delta < 0 ? -delta : delta) * 5u;
  }
  /* The shunt monitor is unavailable with EN low and out of spec at low VOUT. */
  return measured_mv > off_mv;
}
static bool check_input_fault(bool qualified) {
  if (!pd_check_enabled(&settings, PD_CHECK_INPUT_EFUSE) || gpio_get(PD_EFUSE_FLT_PIN)) {
    input_fault_seen = false;
    return false;
  }
  if (!qualified) return false;
  if (!input_fault_seen) fail(FAULT_INPUT_EFUSE);
  input_fault_seen = true;
  return true;
}
static bool start_drive(pd_drive drive) {
  fault_code reason = readback_fault(false);
  if (reason != FAULT_NONE) { fail(reason); return false; }
  if (output_present()) {
    if (milliseconds() - output_changed_at >= OUTPUT_SETTLE_MS) fail(FAULT_OUTPUT_PRESENT);
    return false;
  }
  set_permission(true);
  sleep_ms(READBACK_SETTLE_MS);
  reason = readback_fault(true);
  if (reason != FAULT_NONE) { fail(reason); return false; }

  if (!driver_write_verified(TPS_MODE_REG, TPS_MODE_OFF) || !driver_write_verified(4, TPS_INTERNAL_FB) ||
      !program_reference(pd_reference_code(drive.mv)) || !program_current(drive.ma) || !driver_write_verified(3, 0x00) ||
      !driver_write_verified(5, TPS_CDC_FAULTS)) { fail(FAULT_BUS); return false; }

  uint8_t status;
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC); return false; }
  if (check_input_fault(true)) return false;
  pd_power_tick(&power, &husb238_sink, milliseconds(), false, fan_needs_voltage());
  reason = pd_fault();
  if (reason != FAULT_NONE) { fail(reason); return false; }
  if (measured_mv > BRIDGE_SAFE_MV) { fail(FAULT_OUTPUT_PRESENT); return false; }
  if (pd_check_enabled(&output_settings, PD_CHECK_DRIVER_FAULT)) {
    if (!driver_read(7, &status)) { fail(FAULT_BUS); return false; }
    if (status & TPS_FATAL_STATUS) { fail(FAULT_LOAD); return false; }
  }
  reason = readback_fault(true);
  if (reason != FAULT_NONE) { fail(reason); return false; }
  /* The input can droop while permissions and registers come up. */
  uint16_t available = pd_input_current_limit(&output_settings, input_budget(), drive.mv);
  if (drive.ma > available && !program_current(available)) { fail(FAULT_BUS); return false; }
  settling_ref = 0;
  if (!enable_output(true)) { fail(FAULT_BUS); return false; }
  return true;
}
static bool core0_stalled(void) {
  uint32_t last = atomic_load_explicit(&core0_heartbeat, memory_order_relaxed);
  return pd_check_enabled(&settings, PD_CHECK_CORE0_STALL) && milliseconds() - last >= CORE0_STALL_MS;
}
static void start_output(void) {
  if (core0_stalled()) { fail(FAULT_CORE0_STALL); return; }
  measurement_ok = measure();
  if (!measurement_ok) { fail(FAULT_ADC); return; }
  fault_code reason = readback_fault(false);
  if (reason != FAULT_NONE) { fail(reason); return; }
  if (output_present()) {
    if (milliseconds() - output_changed_at >= OUTPUT_SETTLE_MS) fail(FAULT_OUTPUT_PRESENT);
    return;
  }
  reason = pd_fault();
  if (reason != FAULT_NONE) { fail(reason); return; }
  if (!pd_valid(&settings)) { fail(FAULT_SETTINGS); return; }
  reason = temperature_fault(milliseconds(), &settings);
  if (reason != FAULT_NONE) { fail(reason); return; }
  if (check_input_fault(true)) return;
  if (!pd_qualified) { fail(FAULT_PD); return; }
  if (!fan_ready()) { fail(FAULT_FAN); return; }

  output_settings = settings;
  load_mohm = 0;
  ramp_at = milliseconds();
  ramp_ma_ms = 0;
  pd_thermal_reset(&thermal, milliseconds());
  thermal_sampled_at = cold_sensor.sampled_at;
  active = true;
  fault = FAULT_NONE;
  gpio_put(PD_FAULT_LED_PIN, false);
}
static bool stop_output(void) {
  active = false;
  if (!stop_drive()) { fail(FAULT_BUS); return false; }
  if (!fault_latched()) fault = FAULT_STOP;
  return true;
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
  if (excessive_windows >= 2) fail(FAULT_LIMIT);
}
static pd_polarity applied_direction(void) {
  return gpio_get(PD_TEC_DIR_PIN) ? PD_POLARITY_HEAT : PD_POLARITY_COOL;
}

/* The converter stays off during GPIO commutation. Verify the post-shunt
 * rail, then give the photovoltaic drivers time to release and settle. */
static bool prepare_bridge(pd_polarity wanted, uint32_t now) {
  if (measured_mv > BRIDGE_SAFE_MV) {
    if (now - output_changed_at >= OUTPUT_SETTLE_MS) fail(FAULT_OUTPUT_PRESENT);
    return false;
  }
  if (bridge.phase == BRIDGE_DRIVE) {
    if (gpio_get(PD_BRIDGE_EN_PIN) && wanted == applied_direction()) return true;
    gpio_put(PD_BRIDGE_EN_PIN, false);
    bridge.phase = BRIDGE_GATES_OFF;
    bridge.phase_at = now;
    return false;
  }
  if (now - bridge.phase_at < BRIDGE_GATE_SETTLE_MS) return false;
  bridge.phase_at = now;
  if (bridge.phase == BRIDGE_GATES_ON) {
    if (wanted == applied_direction()) {
      bridge.phase = BRIDGE_DRIVE;
      load_mohm = 0;
      return true;
    }
    gpio_put(PD_BRIDGE_EN_PIN, false);
    bridge.phase = BRIDGE_GATES_OFF;
  } else if (wanted != applied_direction()) {
    gpio_put(PD_TEC_DIR_PIN, wanted == PD_POLARITY_HEAT);
    bridge.phase = BRIDGE_DIRECTION_SET;
  } else {
    gpio_put(PD_BRIDGE_EN_PIN, true);
    bridge.phase = BRIDGE_GATES_ON;
  }
  return false;
}

static void regulate_drive(uint32_t now) {
  pd_polarity wanted = output_settings.polarity;
  pd_drive drive = {output_settings.voltage_mv, output_settings.current_ma};
  drive = pd_budget_drive(&output_settings, input_budget(), drive, load_mohm);
  if (output_settings.mode == PD_MODE_TEMP) {
    if (cold_sensor.sampled_at != thermal_sampled_at) {
      thermal_sampled_at = cold_sensor.sampled_at;
      pd_thermal_step(&thermal, &output_settings, drive.ma, cold_sensor.sixteenths_c, now);
    }
    float demand = thermal.demand_ma;
    if (demand == 0) {
      if (!stop_drive()) fail(FAULT_BUS);
      ramp_at = now;
      ramp_ma_ms = 0;
      return;
    }
    wanted = demand < 0 ? PD_POLARITY_HEAT : PD_POLARITY_COOL;
    float magnitude = demand < 0 ? -demand : demand;
    uint16_t ma = (uint16_t)magnitude / 50u * 50u;
    uint16_t floor_ma = pd_temp_drive_floor(&output_settings);
    if (ma < floor_ma) {
      /* Use the measured load resistance. Stay conservative when
       * no usable measurement exists. The converter cannot regulate below 0.8 V. */
      uint32_t floor_mv = load_mohm ? load_mohm * (uint32_t)floor_ma / 1000u : PD_MIN_MV;
      if (floor_mv > drive.mv) floor_mv = drive.mv;
      uint16_t mv = (uint16_t)(floor_mv * magnitude / floor_ma);
      drive = (pd_drive){mv < PD_MIN_REF_MV ? PD_MIN_REF_MV : mv, floor_ma};
    } else {
      drive = pd_budget_drive(&output_settings, input_budget(), (pd_drive){output_settings.voltage_mv, ma}, load_mohm);
    }
  }
  if (!drive.ma && !running) {
    if (gpio_get(PD_BRIDGE_EN_PIN) || bridge.phase != BRIDGE_DRIVE) disable_output();
    ramp_at = now;
    ramp_ma_ms = 0;
    return;
  }
  if (!running && !prepare_bridge(wanted, now)) {
    ramp_at = now;
    ramp_ma_ms = 0;
    return;
  }
  bool reversing = running && wanted != applied_direction();
  uint32_t slew = output_settings.runtime.slew_ma_per_s;
  if (reversing && !slew) slew = PD_DEFAULT_SLEW_MA_PER_S;
  uint64_t step = (uint64_t)slew * (now - ramp_at);
  ramp_at = now;
  if (reversing) {
    drive.mv = pd_reference_mv(programmed_ref);
    ramp_ma_ms = step < ramp_ma_ms ? ramp_ma_ms - (uint32_t)step : 0;
  } else {
    uint32_t target_ma_ms = drive.ma * 1000u;
    uint64_t reachable = ramp_ma_ms + step;
    ramp_ma_ms = slew && reachable < target_ma_ms ? (uint32_t)reachable : target_ma_ms;
  }
  drive.ma = (uint16_t)(ramp_ma_ms / 50000u * 50u);
  if (!drive.ma) {
    if (running && !stop_drive()) fail(FAULT_BUS);
    return;
  }
  if (!running) start_drive(drive);
  else if (!apply_drive(drive, now)) fail(FAULT_BUS);
}

static bool check_delivery(uint32_t now) {
  if (now - permission_changed_at >= READBACK_SETTLE_MS) {
    fault_code reason = readback_fault(permission);
    if (reason != FAULT_NONE) {
      fail(reason);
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
  bool delivered = measured_ma >= (programmed_ma == 50u ? 25u : 50u) && measured_mv >= 100u &&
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
  fail(reason);
  return false;
}
static void check_output(void) {
  uint32_t now = milliseconds();
  if (active) {
    fault_code reason = pd_fault();
    if (reason != FAULT_NONE) { fail(reason); return; }
    reason = temperature_fault(now, &output_settings);
    if (reason != FAULT_NONE) { fail(reason); return; }
    if (!fan_ready()) { fail(FAULT_FAN); return; }
  }
  if (discharge.active) {
    check_discharge(now);
    return;
  }
  if (running) {
    uint8_t mode, status;
    bool driver_faults = pd_check_enabled(&output_settings, PD_CHECK_DRIVER_FAULT);
    fault_code reason = readback_fault(true);
    if (reason == FAULT_NONE) {
      if (!driver_read(TPS_MODE_REG, &mode)) reason = FAULT_BUS;
      else if (mode != TPS_MODE_ON && driver_faults) reason = FAULT_LOAD;
    }
    if (reason != FAULT_NONE) { fail(reason); return; }
    if (driver_faults && !gpio_get(PD_DRIVER_FAULT_PIN)) { fail(FAULT_LOAD); return; }
    if (!driver_read(7, &status)) { fail(FAULT_BUS); return; }
    if (driver_faults && (status & TPS_FATAL_STATUS)) { fail(FAULT_LOAD); return; }
    constant_current = (status & 0x40u) != 0;
  }
  if (!check_delivery(now) || !measurement_ok || !active) return;

  if (running) {
    if (pd_check_enabled(&output_settings, PD_CHECK_OUTPUT_LIMIT)) check_limits();
    if (!active) return;
    if (measured_mv >= 2000u && measured_mv <= pd_reference_mv(programmed_ref) + 100u &&
        measured_ma && measured_ma >= pd_temp_drive_floor(&output_settings) && measured_ma <= programmed_ma * 105u / 100u &&
        now - ref_changed_at >= OUTPUT_SETTLE_MS)
      load_mohm = (uint32_t)measured_mv * 1000u / measured_ma + 10u; /* Include shunt. */
  }
  regulate_drive(now);
}
static bool read_saved_profile(uint32_t offset, pd_settings *selected, uint32_t *generation) {
  stored_profile record;
  memcpy(&record, FLASH_VIEW(offset), sizeof record);
  if (!pd_profile_read(&record.profile, selected)) return false;
  if (offset == PROFILE_OFFSET && record.generation == UINT32_MAX &&
      record.inverse_generation == UINT32_MAX) {
    *generation = 0; /* Untagged v1–v7 record from before two-sector saves. */
    return true;
  }
  if (record.generation == 0 || record.inverse_generation != ~record.generation) return false;
  *generation = record.generation;
  return true;
}
static bool load_saved_profile(void) {
  uint32_t primary = 0, alternate = 0;
  pd_settings alternate_settings;
  bool primary_ok = read_saved_profile(PROFILE_OFFSET, &saved_settings, &primary);
  bool alternate_ok = read_saved_profile(PROFILE_ALT_OFFSET, &alternate_settings, &alternate);
  saved_offset = primary_ok ? PROFILE_OFFSET : 0;
  saved_generation = primary;
  if (alternate_ok && (!primary_ok || primary == 0 || (int32_t)(alternate - primary) > 0)) {
    saved_offset = PROFILE_ALT_OFFSET;
    saved_generation = alternate;
    saved_settings = alternate_settings;
  }
  return saved_offset != 0;
}
static bool save_profile(void) {
  if (active || !flash_valid || !pd_valid(&settings)) return false;
  uint32_t generation = saved_generation + 1u;
  if (generation == 0) generation = 1; /* Zero is reserved for legacy profiles. */
  stored_profile record = {.generation = generation, .inverse_generation = ~generation};
  pd_profile_make(&record.profile, &settings);
  if (saved_valid && saved_offset &&
      memcmp(&record.profile, FLASH_VIEW(saved_offset), sizeof record.profile) == 0) return true;

  uint32_t offset = saved_offset == PROFILE_OFFSET ? PROFILE_ALT_OFFSET : PROFILE_OFFSET;
  if (!write_flash_page(offset, &record, sizeof record)) return false;
  saved_offset = offset;
  saved_generation = generation;
  saved_settings = settings;
  saved_valid = true;
  return true;
}
static void reply(const char *text) { mailbox.reply = text; }
static void target_text(char *text, size_t size, int centi_c) {
  unsigned magnitude = centi_c < 0 ? (unsigned)-centi_c : (unsigned)centi_c;
  snprintf(text, size, "%s%u.%02u", centi_c < 0 ? "-" : "", magnitude / 100u, magnitude % 100u);
}
static bool append_status(char *text, size_t size, size_t *length, const char *format, ...) {
  va_list args;
  va_start(args, format);
  int written = vsnprintf(text + *length, size - *length, format, args);
  va_end(args);
  if (written < 0 || (size_t)written >= size - *length) return false;
  *length += (size_t)written;
  return true;
}
static bool status_checks(char *text, size_t size) {
  if (!size) return false;
  size_t length = 0;
  *text = '\0';
  for (unsigned i = 0; i < PD_CHECK_COUNT; ++i) {
    if (!pd_check_names[i]) continue;
    if (!append_status(text, size, &length, "%s\"%s\":%u", length ? "," : "", pd_check_names[i],
                       (unsigned)pd_check_enabled(&settings, (pd_check)i))) return false;
  }
  return true;
}
static bool status_overrides(char *text, size_t size) {
  /* Each group covers consecutive fields in order of the command arguments. */
#define FIELD_RANGE(first, last) offsetof(pd_settings, first), \
  offsetof(pd_settings, last) + sizeof(((pd_settings *)0)->last) - offsetof(pd_settings, first)
  static const struct { const char *name; size_t offset, size; } groups[] = {
    {"hot", FIELD_RANGE(limits.hot_cutoff_cc, limits.hot_cutoff_cc)},
    {"cold", FIELD_RANGE(limits.cold_cutoff_cc, limits.cold_cutoff_cc)},
    {"temp", FIELD_RANGE(limits.temp_min_cc, limits.temp_max_cc)},
    {"fan", FIELD_RANGE(limits.fan_mode, limits.fan_max_rpm)},
    {"budget", FIELD_RANGE(runtime.margin_pct, runtime.reserve_mw)},
    {"pd", FIELD_RANGE(runtime.pd_min_mv, runtime.pd_qualify_ms)},
    {"control", FIELD_RANGE(runtime.slew_ma_per_s, runtime.temp_drive_floor_ma)},
    {"probes", FIELD_RANGE(runtime.probe_age_ms, runtime.probe_failures)},
  };
#undef FIELD_RANGE
  pd_settings defaults;
  pd_defaults(&defaults);
  const uint8_t *selected = (const uint8_t *)&settings, *baseline = (const uint8_t *)&defaults;
  if (!size) return false;
  size_t length = 0;
  *text = '\0';
  if (!pd_electrical_in_band(settings.voltage_mv, settings.current_ma) &&
      !append_status(text, size, &length, "\"set\"")) return false;
  if (!pd_gains_in_band(settings.kp_ma_per_c, settings.ki_ma_per_c_s, settings.kd_ma_s_per_c) &&
      !append_status(text, size, &length, "%s\"gains\"", length ? "," : "")) return false;
  for (unsigned i = 0; i < count_of(groups); ++i) {
    if (memcmp(selected + groups[i].offset, baseline + groups[i].offset, groups[i].size) != 0 &&
        !append_status(text, size, &length, "%s\"%s\"", length ? "," : "", groups[i].name)) return false;
  }
  return true;
}
static void pd_status_text(char *text, size_t size) {
  pd_offer contract = power.contract;
  if (!contract.mv) {
    snprintf(text, size, "PD: %s", power.requested.mv ? "negotiating" : "charger too weak");
    return;
  }
  uint32_t charger_mw = (uint32_t)contract.mv * contract.ma / 1000u;
  char watts[16];
  if (charger_mw % 1000u)
    snprintf(watts, sizeof watts, "%u.%02u", (unsigned)(charger_mw / 1000u),
             (unsigned)((charger_mw % 1000u) / 10u));
  else snprintf(watts, sizeof watts, "%u", (unsigned)(charger_mw / 1000u));
  uint32_t budget = (pd_tec_budget_uw(&settings, contract) + 50000u) / 100000u;
  const char *reason = "";
  if (pd_fault() == FAULT_CHARGER_WEAK) reason = " (charger too weak)";
  else if (pd_fault() == FAULT_FAN_VOLTAGE) reason = " (fan needs ≥15 V charger)";
  snprintf(text, size, "PD: %s W charger (%u.0 V %u.%02u A), TEC limited to %u.%u W%s",
           watts, (unsigned)(contract.mv / 1000u), (unsigned)(contract.ma / 1000u),
           (unsigned)((contract.ma % 1000u) / 10u), (unsigned)(budget / 10u),
           (unsigned)(budget % 10u), reason);
}
static void status(void) {
  char hot[85], cold[85]; /* Each probe object needs at most 85 bytes including NUL. */
  static char checks[320], overrides[160];
  char target[12], pd_message[144];
  pd_status_text(pd_message, sizeof pd_message);
  if (!status_checks(checks, sizeof checks) || !status_overrides(overrides, sizeof overrides)) {
    reply("ERR STATUS_TOO_LONG");
    return;
  }
  uint32_t now = milliseconds();
  pd_temp_json(&hot_sensor, now, "hot", hot, sizeof hot);
  pd_temp_json(&cold_sensor, now, "cold", cold, sizeof cold);
  target_text(target, sizeof target, settings.target_centi_c);
  int demand = active && settings.mode == PD_MODE_TEMP ? (int)thermal.demand_ma : 0;
  unsigned magnitude = (unsigned)(demand < 0 ? -demand : demand);
  const pd_setup_limits *l = &settings.limits;
  const pd_runtime_limits *r = &settings.runtime;
  uint16_t floor_ma = pd_temp_drive_floor(&settings);
  const char *fan_mode = l->fan_mode == PD_FAN_REQUIRED ? "REQUIRED" : l->fan_mode == PD_FAN_ANY ? "ANY" : "OFF";
  int length = snprintf(reply_text, sizeof reply_text,
    "{\"status_version\":2,\"run\":%u,\"cc\":%u,\"pd\":%u,\"fault\":\"%s\",\"set_mv\":%u,\"limit_ma\":%u,\"approx_mv\":%u,\"approx_ma\":%u,\"input_mv\":%u,\"saved\":%u,\"boot_ready\":1,"
    "\"active\":%u,\"discharging\":%u,\"fan_ready\":%u,\"stopped\":%u,\"mode\":\"%s\",\"polarity\":\"%s\",\"direction\":\"%s\",\"target_c\":%s,\"kp\":%u,\"ki\":%u,\"kd\":%u,\"drive_ma\":%u,\"demand_ma\":%d,\"drive_floor_pct\":%u,"
    "\"limits\":{\"unlocked\":%u,\"hot_cutoff_cc\":%d,\"cold_cutoff_cc\":%d,\"temp_min_cc\":%d,\"temp_max_cc\":%d,"
    "\"fan_mode\":\"%s\",\"fan_min_rpm\":%u,\"fan_max_rpm\":%u,"
    "\"margin_pct\":%u,\"reserve_mw\":%u,\"pd_min_mv\":%u,\"pd_max_mv\":%u,\"pd_qualify_ms\":%u,"
    "\"slew_ma_per_s\":%u,\"temp_drive_floor_ma\":%u,\"probe_age_ms\":%u,\"probe_failures\":%u},\"checks\":{%s},\"overrides\":[%s],%s,%s,\"pd_status\":\"%s\"}",
    (unsigned)running, (unsigned)constant_current, (unsigned)pd_ready(), fault_names[fault],
    (unsigned)settings.voltage_mv, (unsigned)settings.current_ma, (unsigned)measured_mv,
    (unsigned)measured_ma, (unsigned)input_mv, (unsigned)saved_valid,
    (unsigned)active, (unsigned)discharge.active, (unsigned)fan_ready(), (unsigned)(fault == FAULT_STOP),
    settings.mode == PD_MODE_TEMP ? "TEMP" : "FIXED",
    settings.polarity == PD_POLARITY_HEAT ? "HEAT" : "COOL",
    applied_direction() == PD_POLARITY_HEAT ? "HEAT" : "COOL", target,
    (unsigned)settings.kp_ma_per_c, (unsigned)settings.ki_ma_per_c_s, (unsigned)settings.kd_ma_s_per_c,
    running ? (unsigned)programmed_ma : 0u, demand, !magnitude ? 0u : magnitude >= floor_ma ? 100u : magnitude * 100u / floor_ma,
    (unsigned)settings.limits_unlocked, l->hot_cutoff_cc, l->cold_cutoff_cc, l->temp_min_cc, l->temp_max_cc,
    fan_mode, l->fan_min_rpm, l->fan_max_rpm,
    r->margin_pct, r->reserve_mw, r->pd_min_mv, r->pd_max_mv, r->pd_qualify_ms,
    r->slew_ma_per_s, r->temp_drive_floor_ma, r->probe_age_ms, r->probe_failures, checks, overrides, hot, cold, pd_message);
  reply(length >= 0 && (size_t)length < sizeof reply_text ? reply_text : "ERR STATUS_TOO_LONG");
}
static void change_setup_limits(const pd_command *c) {
  if (active) { reply("ERR STOP_FIRST"); return; }
  pd_settings next = settings;
  pd_setup_limits *l = &next.limits;
  pd_runtime_limits *r = &next.runtime;
  const uint16_t *v = c->values;
  switch (c->limit) {
  case LIMIT_HOT:
    l->hot_cutoff_cc = c->temperatures[0]; break;
  case LIMIT_COLD:
    l->cold_cutoff_cc = c->temperatures[0]; break;
  case LIMIT_TEMP:
    l->temp_min_cc = c->temperatures[0]; l->temp_max_cc = c->temperatures[1]; break;
  case LIMIT_FAN:
    l->fan_mode = c->fan_mode;
    if (c->fan_mode == PD_FAN_REQUIRED) { l->fan_min_rpm = v[0]; l->fan_max_rpm = v[1]; }
    break;
  case LIMIT_BUDGET:
    r->margin_pct = v[0]; r->reserve_mw = v[1]; break;
  case LIMIT_PD:
    r->pd_min_mv = v[0]; r->pd_max_mv = v[1];
    if (c->enabled) r->pd_qualify_ms = v[2];
    break;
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
  bool pd_changed = ((r->checks ^ old->checks) & (PD_CHECK_BIT(PD_CHECK_PD_WINDOW) | PD_CHECK_BIT(PD_CHECK_FAN_VOLTAGE))) ||
                    r->pd_min_mv != old->pd_min_mv || r->pd_max_mv != old->pd_max_mv ||
                    r->pd_qualify_ms != old->pd_qualify_ms;
  bool fan_power_changed = (l->fan_mode == PD_FAN_OFF) != (settings.limits.fan_mode == PD_FAN_OFF);
  settings = next;
  if (fan_power_changed || pd_changed) {
    pd_qualified = session.ready_previous = false;
    power = (pd_power){.scan_at = milliseconds()};
  }
  if (fan_changed || pd_changed) configure_fan();
  configure_probes();
  reply("OK LIMITS");
}
static void execute_command(pd_command c) {
  if (boot_pending) { reply("ERR BOOT_PENDING"); return; }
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
  case CMD_POLARITY:
    if (active && settings.mode == PD_MODE_TEMP) { reply("ERR STOP_FIRST"); break; }
    settings.polarity = output_settings.polarity = c.polarity;
    reply("OK POLARITY"); break;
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
    if (!c.enabled) c.kd_ma_s_per_c = settings.kd_ma_s_per_c;
    if (!settings.limits_unlocked && !pd_gains_in_band(c.kp_ma_per_c, c.ki_ma_per_c_s, c.kd_ma_s_per_c)) {
      reply("ERR UNLOCK_LIMITS"); return;
    }
    settings.kp_ma_per_c = c.kp_ma_per_c; settings.ki_ma_per_c_s = c.ki_ma_per_c_s;
    settings.kd_ma_s_per_c = c.kd_ma_s_per_c;
    reply("OK GAINS"); break;
  case CMD_RUN:
    if (discharge.active) { reply("ERR OUTPUT_DISCHARGING"); break; }
    if (!active) start_output();
    reply(active ? "OK RUN" : "ERR RUN_CHECK_STATUS"); break;
  case CMD_STOP:
    reply(stop_output() ? "OK STOP" : "ERR STOP_BUS"); break;
  case CMD_SAVE:
    if (active) reply("ERR STOP_FIRST");
    else if (discharge.active) reply("ERR OUTPUT_DISCHARGING");
    else {
      bool ok = save_profile(); if (!ok) fail(FAULT_SAVE);
      reply(ok ? "OK SAVE" : "ERR SAVE");
    }
    break;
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
    (void)stop_output(); reply("OK BOOT");
    boot_pending = true; boot_deadline = milliseconds() + 50u; break;
  case CMD_HELP:
    reply("SET <mV> <mA> | MODE FIXED/TEMP | POLARITY COOL/HEAT | TARGET <C> | GAINS <Kp> <Ki> [Kd] | "
          "UNLOCK LIMITS | LOCK LIMITS | LIMITS HOT/COLD/TEMP/FAN/BUDGET/PD/CONTROL/PROBES | LIMITS CHECK <name> ON/OFF | SAVE | RUN/START | STOP | STATUS | BOOT"); break;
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
  pd_power_tick(&power, &husb238_sink, now, !active && !discharge.active, fan_needs_voltage());
  bool was_qualified = pd_qualified;
  pd_qualified = pd_session_tick(&session, pd_ready(), now, settings.runtime.pd_qualify_ms);
  bool input_fault = check_input_fault(was_qualified || pd_qualified || active);
  if (!measurement_ok && (active || !fault_latched())) fail(FAULT_ADC);
  update_fan(now, pd_qualified && !input_fault);
  if (active && core0_stalled()) fail(FAULT_CORE0_STALL);
  check_output();

  bool slow_blink = now % 1000u < 500u;
  fault_code charger_fault = pd_fault();
  bool weak = charger_fault == FAULT_CHARGER_WEAK || charger_fault == FAULT_FAN_VOLTAGE;
  gpio_put(PD_RUN_LED_PIN, running && (input_budget() >= FULL_TEC_BUDGET_UW || slow_blink));
  gpio_put(PD_FAULT_LED_PIN, fault_latched() || (weak && slow_blink));
}
static void supervise_once(void) {
  poll_power();
  service_mailbox();
  if (boot_pending && (int32_t)(milliseconds() - boot_deadline) >= 0 && !discharge.active) {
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
  watchdog_enable(500, false);
  flash_valid = flash_identify();
  pd_defaults(&settings);
  saved_valid = flash_valid && load_saved_profile();
  if (saved_valid) settings = saved_settings;
  configure_fan();
  configure_probes();
  power.scan_at = milliseconds();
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
