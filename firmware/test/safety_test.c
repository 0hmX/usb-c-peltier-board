#include <setjmp.h>
#include <stdio.h>
#include <string.h>
#include "pico_sdk_stub.h"

/* Exercise the application paths, including the actual STATUS and STOP replies. */
#define main firmware_main
#include "../src/main.c"
#undef main

void pd_onewire_init(unsigned pin) { (void)pin; }
static pd_temp_status missing_probe(unsigned pin) { (void)pin; return PD_TEMP_MISSING; }
const pd_temp_bus pd_onewire_bus = {.reset = missing_probe};
void pd_usb_identity_init(void) {}

static bool passed, manual_output;
static void follow_output(void);
static unsigned applied_current(void);
static unsigned applied_voltage(void) {
  return pd_reference_mv((uint16_t)(converter_registers[0] | converter_registers[1] << 8));
}
static void begin_trace(float hot, float cold);
static void trace_second(float hot, float cold);
#define CHECK(condition) do { \
  if (!(condition)) { printf("  line %d: %s\n", __LINE__, #condition); passed = false; } \
} while (0)

static const char *send(const char *line) {
  cdc_reply[0] = '\0';
  core0_alive();
  command(line);
  return cdc_reply;
}

static void dispatch_on_core1(void) {
  test_core = 1;
  service_mailbox();
  test_core = 0;
}
static unsigned setup_core_mask, loop_core_mask;
void user_setup(void) { setup_core_mask |= 1u << test_core; }
void user_loop(void) { loop_core_mask |= 1u << test_core; }

static void reset_fixture(void) {
  now_ms = 100;
  core0_alive();
  on_idle = dispatch_on_core1;
  boot_pending = usb_boot_pending = usb_started = usb_attached = false;
  flash_lockout_available = true;
  adc_values[3] = 0;
  program_present = false;
  memset(watchdog_regs.scratch, 0, sizeof watchdog_regs.scratch);
  memset(gpio_state, 0, sizeof gpio_state);
  gpio_state[PD_DRIVER_FAULT_PIN] = true;
  gpio_state[TEST_EFUSE_FLT_PIN] = true;
  loop_test_opens = loop_test_releases = true;
  interlock_edge = driver_interlock_edge = 0;
  loop_test_en_stuck = false;
  en_rise_delay_ms = loop_test_pulses = mode_off_writes = 0;
  gpio_state[PD_FAN_TACH_PIN] = true;
  tach_pulses = tach_raw_edges = tach_fall_us = tach_rise_us = tach_gaps = 0;
  tach_has_fall = tach_has_rise = tach_valid_fall = false;
  fan.sampling = interlock_high = interlock_tripped = interlock_reported = false;
  fan.good_windows = 0;
  output_checked_at = output_changed_at = permission_changed_at = output_bad_ms = output_last_bad_at = 0;
  permission = manual_output = pd_qualified = input_fault_seen = boot_autostart = false;
  flash_valid = true;
  memset(flash_data, 0xFF, sizeof flash_data);
  flash_programs = flash_erases = flash_erase_ms = 0;
  en_override = -1;
  flash_program_bytes = FLASH_PAGE_SIZE;
  scan_journal();
  gpio_init_safe();
  memset(converter_registers, 0, sizeof converter_registers);
  memset(pd_registers, 0, sizeof pd_registers);
  memset(live_writes, 0, sizeof live_writes);
  peak_live_ref_product = 0;
  i2c_ok = true;
  corrupt_live_current_readback = false;
  adc_values[0] = adc_values[1] = 0;
  adc_values[2] = 3333; /* About 21 V. */
  pd_defaults(&settings);
  configure_fan();
  pd_set(&settings, 12000, 6000);
  saved_settings = settings;
  saved_valid = true;
  session = (pd_session){0};
  pd_temp_init(&hot_sensor, PD_HOT_SENSOR_PIN, now_ms);
  pd_temp_init(&cold_sensor, PD_COLD_SENSOR_PIN, now_ms);
  fault = FAULT_NONE;
  kill();
  measurement_ok = measure();
}

static void hot_sample(int16_t sixteenths) {
  hot_sensor.valid = hot_sensor.ever_valid = true;
  hot_sensor.status = PD_TEMP_OK;
  hot_sensor.sampled_at = now_ms;
  hot_sensor.sixteenths_c = sixteenths;
}

static void cold_sample(float celsius) {
  cold_sensor.valid = cold_sensor.ever_valid = true;
  cold_sensor.status = PD_TEMP_OK;
  cold_sensor.sampled_at = now_ms;
  cold_sensor.sixteenths_c = (int16_t)(celsius * 16.0f + 0.5f);
}

/* Drive GPIO levels and the same output/session checks as the application loop. */
static void advance_power_fixture(bool fan_spinning) {
  now_ms += 10;
  gpio_put(PD_FAN_TACH_PIN, !fan_spinning || (now_ms / 10) % 2 != 0);
  if (!manual_output) follow_output();
}
static void safety_tick(bool fan_spinning) {
  advance_power_fixture(fan_spinning);
  core0_alive();
  poll_power();
}

static void safety_seconds(unsigned seconds, int hot, int cold, bool fan_spinning) {
  for (unsigned tick = 0; tick < seconds * 100; ++tick) {
    if (tick % 100 == 0) {
      hot_sample((int16_t)(hot * 16));
      cold_sample((float)cold);
    }
    safety_tick(fan_spinning);
  }
}

static void spin_up(void) {
  for (unsigned tick = 0; tick <= 300; ++tick) safety_tick(true);
  CHECK(fan_ready());
}

static void run_cool(void) {
  if (!fan_ready()) spin_up();
  follow_output();
  hot_sample(35 * 16);
  if (!pd_temp_fresh(&cold_sensor, now_ms)) cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void stop_bus_failure(void) {
  run_cool();
  i2c_ok = false;
  CHECK(strcmp(send("STOP"), "ERR STOP_BUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !running && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"BUS\"") != NULL);
}

static void idle_with_fresh_probes(void) {
  spin_up();
  cold_sample(25);
  safety_tick(true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  hot_sample(35 * 16);
  safety_tick(true);
  CHECK(!active && !running);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void run_requires_fresh_hot_sample(void) {
  spin_up();
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !session.safety_latched);
  hot_sample(35 * 16);
  now_ms += 2001;
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !session.safety_latched);
  run_cool();
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !running);
}

static void overtemperature(void) {
  run_cool();
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100));
  check_output();
  CHECK(running);
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  check_output();
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void hot_start(void) {
  safety_seconds(4, 71, 25, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void invalid_or_stale_hot_sample(void) {
  run_cool();
  hot_sensor.valid = false;
  hot_sensor.status = PD_TEMP_CRC;
  check_output();
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"HOT_SENSOR\"") != NULL);

  run_cool();
  now_ms = hot_sensor.sampled_at + 2001;
  cold_sample(25);
  check_output();
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"HOT_SENSOR\"") != NULL);
}

static void current_sample(uint16_t raw) {
  now_ms += 10;
  adc_values[0] = raw;
  measurement_ok = measure();
  if (running) check_output();
}

static void adc_noise(void) {
  run_cool();
  safety_seconds(3, 37, 25, true);
  CHECK(applied_current() == pd_input_current_limit(&settings, input_mv, 12000));
  for (unsigned i = 0; i < 8; ++i) current_sample(1365); /* About 5500 mA. */
  for (unsigned i = 0; i < 3; ++i) current_sample(1651); /* About 6652 mA. */
  for (unsigned i = 0; i < 8; ++i) current_sample(1365);
  CHECK(running && !session.safety_latched);
}

static void sustained_adc_excess(void) {
  const uint16_t sustained_current = 1700; /* About 6850 mA. */
  run_cool();
  safety_seconds(3, 37, 25, true);
  CHECK(applied_current() == pd_input_current_limit(&settings, input_mv, 12000));
  limit_samples = 0;
  limit_mv_sum = limit_ma_sum = 0;
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(running);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(1365);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(running);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"LIMIT\"") != NULL);
}

static void retained_fault_reason(void) {
  run_cool();
  gpio_state[PD_DRIVER_FAULT_PIN] = false;
  check_output();
  CHECK(strstr(send("STATUS"), "\"fault\":\"LOAD\"") != NULL);
  fault = restore_fault(true);
  CHECK(strstr(send("STATUS"), "\"fault\":\"LOAD\"") != NULL);
  CHECK(restore_fault(false) == FAULT_LOAD);
  CHECK(strcmp(send("CLEAR"), "ERR RUN_REQUIRED\r\n") == 0);
  CHECK(restore_fault(false) == FAULT_LOAD);
  watchdog_regs.scratch[FAULT_SCRATCH_INDEX] = 0x53414645u;
  CHECK(restore_fault(false) == FAULT_RESET);
}

static unsigned applied_current(void) {
  return gpio_state[PD_PERMISSION_PIN] && (converter_registers[6] & 0x80u)
         ? (converter_registers[2] & 0x7Fu) * 50u : 0u;
}

static void thermal_startup_fault(int hot, int cold, const char *reason) {
  begin_trace(25, 25);
  CHECK(running && applied_current() <= 1500);
  safety_seconds(46, hot, cold, true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), reason) != NULL);
}

static void reversed_thermal_response(void) {
  thermal_startup_fault(19, 32, "\"fault\":\"POLARITY_OR_PROBE_SWAP\"");
}

static void detached_hot_probe(void) {
  thermal_startup_fault(25, 17, "\"fault\":\"PROBE_DETACHED\"");
}

static void pilot_requires_measured_energy(void) {
  begin_trace(25, 25);
  /* Low voltage under real CC meets delivery checks but supplies little energy. */
  manual_output = true;
  follow_output();
  adc_values[1] = 35; /* 0.245 V in CC. */
  safety_seconds(12, 27, 23, true);
  CHECK(running && applied_current() <= 1500);
  manual_output = false;
  safety_seconds(4, 27, 23, true);
  CHECK(running && applied_current() == pd_input_current_limit(&settings, input_mv, 12000));
}

static void cold_overtemperature(void) {
  begin_trace(35, 50);
  CHECK(running);
  cold_sample(50.0625f);
  safety_tick(true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_OVERTEMP\"") != NULL);
  CHECK(strcmp(send("CLEAR"), "ERR RUN_REQUIRED\r\n") == 0);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_OVERTEMP\"") != NULL);
}

static void fixed_requires_cold_probe(void) {
  saved_valid = false;
  safety_seconds(4, 35, 25, true);
  cold_sensor.valid = false;
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  cold_sensor.valid = false;
  safety_tick(true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);
}

static void fan_required_at_start(void) {
  safety_seconds(4, 35, 25, false);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  safety_seconds(1, 35, 25, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  safety_seconds(2, 35, 25, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void stalled_fan(void) {
  run_cool();
  CHECK(running);
  safety_seconds(1, 38, 22, false);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"FAN_FAULT\"") != NULL);
}

static void interlock_open_between_polls(void) {
  run_cool();
  gpio_put(PD_INTERLOCK_PIN, true);
  CHECK(!gpio_get(PD_DRIVER_EN_SENSE_PIN));
  now_ms += 6;
  gpio_put(PD_INTERLOCK_PIN, false);
  safety_tick(true);
  CHECK(!active && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"INTERLOCK_OPEN\"") != NULL);
  safety_seconds(4, 35, 25, true);
  CHECK(!active);
  CHECK(strcmp(send("START"), "OK RUN\r\n") == 0);
}
static void minimum_target(void) {
  CHECK(strcmp(send("TARGET -5.00"), "OK TARGET CLAMPED 10.00\r\n") == 0);
  CHECK(strstr(send("STATUS"), "\"target_c\":10.00") != NULL);
}

static bool select_temperature(const char *target) {
  saved_valid = false;
  CHECK(strcmp(send("MODE TEMP"), "OK MODE\r\n") == 0);
  if (!passed) return false;
  CHECK(strcmp(send(target), "OK TARGET\r\n") == 0);
  return passed;
}

static void thermal_second(float cold) {
  now_ms += 1000;
  /* Retain a weak HOT rise at floor current, even on the pilot. */
  hot_sample((applied_current() ? 37 : 35) * 16);
  cold_sample(cold);
  measured_ma = (uint16_t)applied_current();
  measured_mv = measured_ma ? (uint16_t)applied_voltage() : 0;
  check_output();
}

static float plant_second(float cold, float ambient) {
  thermal_second(cold);
  return cold + (ambient - cold - 0.008f * applied_current()) / 60.0f;
}

static void thermal_control(void) {
  if (!select_temperature("TARGET 15.00")) return;
  CHECK(strcmp(send("SET 15000 4800"), "OK SET\r\n") == 0);
  spin_up();
  cold_sample(45);
  run_cool();
  CHECK(strstr(send("STATUS"), "\"mode\":\"TEMP\"") != NULL);
  CHECK(strstr(send("STATUS"), "\"target_c\":15.00") != NULL);
  CHECK(strstr(send("STATUS"), "\"drive_ma\":") != NULL);
  CHECK(strstr(send("STATUS"), "\"duty_pct\":") != NULL);
  CHECK(strcmp(send("SAVE"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("SET 12000 5500"), "ERR STOP_FIRST\r\n") == 0);

  /* Verify the pilot, then hold COLD far above target to saturate the PI. */
  thermal_second(42);
  thermal_second(42);
  CHECK(running && active && response.verified);
  unsigned previous = applied_current();
  const uint16_t voltage = (uint16_t)(converter_registers[0] | converter_registers[1] << 8);
  CHECK(voltage == pd_reference_code(15000));
  for (unsigned second = 0; second < 300; ++second) {
    thermal_second(45);
    unsigned ma = applied_current();
    CHECK(ma >= 500 && ma <= 4800);
    CHECK(100ull * applied_voltage() * ma <= 85ull * (4100u * input_mv - 6000000u));
    CHECK(ma <= previous + 100 && previous <= ma + 100);
    previous = ma;
  }
  CHECK(previous == pd_input_current_limit(&settings, input_mv, 15000) && live_writes[2] > 0 && live_writes[0] == 0 && live_writes[1] == 0);

  /* Release saturation into a plant with a reachable 15 C equilibrium. */
  float cold = 25, lowest = cold;
  for (unsigned second = 0; second < 900; ++second) {
    cold = plant_second(cold, 25);
    if (cold < lowest) lowest = cold;
  }
  CHECK(lowest >= 14.6f && cold >= 14.8f && cold <= 15.2f);
  CHECK(applied_current() >= 1100 && applied_current() <= 1400);
}

static void thermal_cold_fault(void) {
  if (!select_temperature("TARGET 25")) return;
  spin_up();
  hot_sample(35 * 16);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !session.safety_latched);
  cold_sample(25);
  run_cool();
  CHECK(applied_current() == 0);
  now_ms += 2001;
  hot_sample(35 * 16);
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);
  fault = restore_fault(true);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);

  cold_sample(25);
  run_cool();
  cold_sensor.valid = false;
  cold_sensor.status = PD_TEMP_CRC;
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);

  cold_sample(25);
  run_cool();
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  cold_sensor.valid = false;
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void thermal_live_readback(void) {
  if (!select_temperature("TARGET 10")) return;
  spin_up();
  cold_sample(30);
  run_cool();
  corrupt_live_current_readback = true;
  for (unsigned second = 0; second < 20 && !session.safety_latched; ++second) thermal_second(30);
  CHECK(live_writes[2] > 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"BUS\"") != NULL);
}

static void legacy_profile_loads_fixed(void) {
  const uint8_t v1[] = {0x31,0x50,0x44,0x50,1,0,0xE0,0x2E,0x7C,0x15,1,0,0x0B,0x42,0xE4,0xEF};
  pd_profile record = {0};
  memcpy(&record, v1, sizeof v1);
  CHECK(pd_profile_read(&record, &saved_settings));
  settings = saved_settings;
  safety_seconds(4, 35, 25, true);
  CHECK(!active);
  run_cool();
  safety_seconds(3, 37, 24, true);
  CHECK(running && applied_current() == 5500);
  CHECK(strstr(send("STATUS"), "\"mode\":\"FIXED\"") != NULL);
  pd_profile_make(&record, &saved_settings);
  CHECK(record.version == 5);
}

static void saved_temperature_profile(void) {
  pd_set(&saved_settings, 10000, 2000);
  saved_settings.mode = PD_MODE_TEMP;
  saved_settings.target_centi_c = 1000;
  spin_up();
  hot_sample(35 * 16);
  safety_tick(true);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
  cold_sample(45);
  safety_tick(true);
  CHECK(!active);
  settings = saved_settings;
  run_cool();
  CHECK(active && running);
  CHECK(strcmp(send("MODE FIXED"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("GAINS 300 10"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);

  CHECK(strcmp(send("SET 15000 4800"), "OK SET\r\n") == 0);
  run_cool();
  CHECK((converter_registers[0] | converter_registers[1] << 8) == pd_reference_code(10000));
  for (unsigned second = 0; second < 60; ++second) thermal_second(45);
  CHECK(applied_current() == 2000);
  CHECK(strcmp(send("TARGET 50"), "OK TARGET\r\n") == 0);
  for (unsigned second = 0; second < 60; ++second) thermal_second(45);
  CHECK(active && !running && applied_current() == 0);
}

/* Drop all watchdog scratch values and re-run the boot latch setup. */
static void power_on_reset(void) {
  kill();
  memset(watchdog_regs.scratch, 0, sizeof watchdog_regs.scratch);
  now_ms = 0;
  restore_session(false);
  tach_pulses = tach_raw_edges = tach_fall_us = tach_rise_us = tach_gaps = 0;
  tach_has_fall = tach_has_rise = tach_valid_fall = false;
  configure_fan();
  interlock_high = interlock_tripped = interlock_reported = false;
  output_checked_at = output_changed_at = permission_changed_at = output_bad_ms = output_last_bad_at = 0;
}

static void stop_survives_por(void) {
  run_cool();
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  power_on_reset();
  safety_seconds(5, 35, 25, true);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"stopped\":1") != NULL);
  CHECK(strcmp(send("START"), "OK RUN\r\n") == 0);
}

static void retired_fault_survives_por(void) {
  const safety_record record = {1u, 19u, ~1u, ~19u};
  memcpy(flash_data, &record, sizeof record);
  power_on_reset();
  CHECK(session.safety_latched && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"RESET_OR_PROTECTION\"") != NULL);
}

static void fault_survives_por(void) {
  run_cool();
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  CHECK(!active && session.safety_latched);
  power_on_reset();
  safety_seconds(5, 35, 25, true);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
  send("CLEAR");
  adc_values[2] = 0;
  safety_seconds(2, 35, 25, false);
  adc_values[2] = 3174;
  safety_seconds(5, 35, 25, true);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
}

static void open_interlock(void) {
  run_cool();
  CHECK(running);
  gpio_put(PD_INTERLOCK_PIN, true);
  safety_tick(true);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !active);
  safety_seconds(1, 35, 25, true);
  CHECK(strstr(send("STATUS"), "\"fault\":\"INTERLOCK_OPEN\"") != NULL);
  CHECK(strncmp(send("START"), "ERR ", 4) == 0);
  gpio_put(PD_INTERLOCK_PIN, false);
  power_on_reset();
  safety_seconds(4, 35, 25, true);
  CHECK(!active);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void late_hot_detach(void) {
  begin_trace(25, 25);
  safety_seconds(36, 36, 18, true);
  CHECK(running);
  safety_seconds(25, 25, 16, true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"PROBE_DETACHED\"") != NULL);
}

static void warm_restart(void) {
  begin_trace(40, 25);
  CHECK(running);
  safety_seconds(35, 38, 19, true);
  CHECK(running && !session.safety_latched);
}

static void warm_load(void) {
  if (!select_temperature("TARGET 20")) return;
  cold_sample(42);
  CHECK(strcmp(send("SET 12000 6000"), "OK SET\r\n") == 0);
  spin_up();
  hot_sample(25 * 16);
  cold_sample(42);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  for (unsigned second = 0; second < 40; ++second) {
    now_ms += 1000;
    /* A large heatsink may change little during the first powered window. */
    hot_sample((25 + (int)(second > 24 ? second - 24 : 0) / 3) * 16);
    cold_sample((float)(42 - (int)(second < 28 ? second : 28) / 4));
    measured_ma = (uint16_t)applied_current();
    measured_mv = measured_ma ? 12000 : 0;
    check_output();
  }
  CHECK(active && running && !session.safety_latched);
}

static void reversed_trips_early(void) {
  begin_trace(25, 25);
  CHECK(running);
  safety_seconds(3, 22, 29, true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"POLARITY_OR_PROBE_SWAP\"") != NULL);
}

static void tach_noise(void) {
  run_cool();
  for (unsigned tick = 0; tick < 90; ++tick) {
    for (unsigned glitch = 0; glitch < 20; ++glitch) {
      gpio_put(PD_FAN_TACH_PIN, true);
      gpio_put(PD_FAN_TACH_PIN, false);
    }
    safety_tick(true);
  }
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"FAN_FAULT\"") != NULL);
}

static void cold_floor(void) {
  run_cool();
  cold_sample(9.9375f);
  safety_tick(true);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_FLOOR\"") != NULL);
}

static void interrupted_output_is_inhibited(void) {
  run_cool();
  /* The STOP/fault record may tear during a brownout. The record verified
   * before EN rose must still block automatic start after true POR. */
  flash_program_bytes = sizeof(uint32_t);
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);
  flash_program_bytes = FLASH_PAGE_SIZE;
  power_on_reset();
  safety_seconds(5, 35, 25, true);
  CHECK(!active && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"RESET_OR_PROTECTION\"") != NULL);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void journal_rollover(void) {
  unsigned pages = FLASH_SECTOR_SIZE / FLASH_PAGE_SIZE;
  for (unsigned i = 0; i < pages / 2; ++i) {
    run_cool();
    CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  }
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(flash_programs == pages && flash_erases == 0);

  flash_program_bytes = sizeof(uint32_t);
  CHECK(!retain_fault(FAULT_RESET));
  CHECK(flash_erases == 1);
  power_on_reset();
  CHECK(fault == FAULT_STOP && session.safety_latched);

  flash_program_bytes = FLASH_PAGE_SIZE;
  run_cool();
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  for (unsigned i = 1; i <= pages / 2; ++i) {
    run_cool();
    CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  }
  CHECK(flash_erases == 3);
  power_on_reset();
  CHECK(fault == FAULT_STOP && session.safety_latched);
}

static void reattach_after_active_pd_loss(void) {
  run_cool();
  adc_values[2] = 0;
  safety_seconds(2, 35, 25, false);
  CHECK(!active && session.safety_latched);
  adc_values[2] = 3174;
  safety_seconds(5, 35, 25, true);
  CHECK(!active && session.safety_latched);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void late_hot_stuck_after_increased_drive(void) {
  begin_trace(25, 25);
  safety_seconds(5, 36, 23, true);
  manual_output = true;
  adc_values[0] = 1489; /* About 6 A at 2 V, within the CC tolerance. */
  adc_values[1] = 286;
  safety_seconds(30, 36, 23, true);
  CHECK(running);
  adc_values[1] = 1142; /* Increase delivered power from 12 to 48 W. */
  for (unsigned s = 0; s < 15 && active; ++s) {
    hot_sample(36 * 16);
    cold_sample(17);
    for (unsigned tick = 0; tick < 100 && active; ++tick) safety_tick(true);
  }
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"PROBE_DETACHED\"") != NULL);
}

static void quiet_fan(void) {
  for (unsigned tick = 0; tick < 425; ++tick) {
    now_ms += 10;
    gpio_put(PD_FAN_TACH_PIN, tick % 5 != 0);
    if (tick % 100 == 0) {
      hot_sample(35 * 16);
      cold_sample(25);
    }
    if (!manual_output) follow_output();
  poll_power();
  }
  CHECK(fan_ready() && !active);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void cold_floor_opt_in_persists_on_save(void) {
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  CHECK(strcmp(send("ALLOW-SUBAMBIENT ON"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("ALLOW-SUBAMBIENT ON"), "OK ALLOW-SUBAMBIENT\r\n") == 0);
  CHECK(settings.limits.cold_floor_cc == PD_PROBE_MIN_CC);
  CHECK(pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &saved_settings) && !saved_settings.limits_unlocked);
  CHECK(saved_settings.limits.cold_floor_cc == PD_FLOOR_DEFAULT_CC);
  CHECK(strcmp(send("LOCK LIMITS"), "ERR RESTORE_SAFE_LIMITS\r\n") == 0);
  safety_seconds(5, 35, 9, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(active && running);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  power_on_reset();
  CHECK(pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &settings) && settings.limits_unlocked);
  CHECK(settings.limits.cold_floor_cc == PD_PROBE_MIN_CC);
  CHECK(strcmp(send("ALLOW-SUBAMBIENT OFF"), "OK ALLOW-SUBAMBIENT\r\n") == 0);
  CHECK(strcmp(send("LOCK LIMITS"), "OK LOCK LIMITS\r\n") == 0);
}

static void status_fits(void) {
  pd_set(&settings, 15000, 4800);
  settings.mode = PD_MODE_TEMP;
  settings.limits.temp_min_cc = settings.target_centi_c = -5500;
  settings.limits_unlocked = true;
  settings.kp_ma_per_c = PD_MAX_KP;
  settings.ki_ma_per_c_s = PD_MAX_KI;
  active = running = true;
  thermal.demand_ma = programmed_ma = 4800;
  measured_mv = measured_ma = input_mv = UINT16_MAX;
  now_ms = UINT32_MAX;
  hot_sensor.ever_valid = cold_sensor.ever_valid = true;
  hot_sensor.sampled_at = cold_sensor.sampled_at = 0;
  hot_sensor.status = cold_sensor.status = PD_TEMP_CONVERSION;
  fault = FAULT_POLARITY_OR_PROBE_SWAP;
  const char *response = send("STATUS");
  CHECK(strstr(response, ",\"cold_age_ms\":4294967295,\"cold_status\":\"CONVERSION\"}\r\n") != NULL);
  CHECK(strstr(response, "\"target_c\":-55.00") != NULL);
  CHECK(strlen(response) < CFG_TUD_CDC_TX_BUFSIZE);
}

/* Feed the real polling path with the applied register current and controlled
 * synthetic probe traces. This fixture models neither heat transfer nor ADC error. */
static void follow_output(void) {
  uint16_t ma = (uint16_t)applied_current();
  adc_values[0] = (uint16_t)((ma * 4095u + 16499u) / 16500u);
  adc_values[1] = ma ? (uint16_t)((applied_voltage() * 53235u + 372899u) / 372900u) : 0;
}
static void trace_second(float hot, float cold) {
  hot_sample((int16_t)(hot * 16.0f + 0.5f));
  cold_sample(cold);
  for (unsigned i = 0; i < 100; ++i) {
    safety_tick(true);
  }
}
static void begin_trace(float hot, float cold) {
  adc_values[0] = adc_values[1] = 0;
  spin_up();
  hot_sample((int16_t)(hot * 16.0f + 0.5f));
  cold_sample(cold);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}
static void expect_trip(const char *reason) {
  CHECK(!active && !running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strcmp(fault_names[fault], reason) == 0);
}

static void detached_warming_in_exhaust(void) {
  pd_set(&settings, 12000, 5500);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 120 && active; ++s)
    trace_second(25 + 0.3125f * (s < 8 ? s : 8) / 8, 25 - (s < 13 ? s : 13));
  expect_trip("PROBE_DETACHED");
}
static void flat_bench_probes(void) {
  pd_set(&settings, 12000, 5500);
  begin_trace(25, 25);
  for (unsigned s = 0; s < 120 && active; ++s) trace_second(25, 25);
  expect_trip("PROBE_DETACHED");
}
static void flat_bench_probes_high_power(void) {
  adc_values[2] = 3333; /* About 21 V. */
  begin_trace(25, 25);
  for (unsigned s = 0; s < 120 && active; ++s) trace_second(25, 25);
  expect_trip("PROBE_DETACHED");
}
static void detached_with_slow_cold_plate(void) {
  pd_set(&settings, 12000, 5500);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 120 && active; ++s)
    trace_second(25, 25 - 0.25f * (s < 52 ? s : 52));
  expect_trip("PROBE_DETACHED");
}
static void slow_mid_run_detach(void) {
  pd_set(&settings, 12000, 5500);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 15; ++s) trace_second(25 + s * 25.0f / 15, 25 - s * 10.0f / 15);
  CHECK(running && applied_current() > 1500);
  float hot = 50;
  for (unsigned s = 0; s < 180 && active; ++s) {
    hot = 25 + (hot - 25) * 0.983471f; /* Exponential cooldown, tau = 60 s. */
    trace_second(hot, 15);
  }
  expect_trip("PROBE_DETACHED");
}
static void slow_reversed_tec(void) {
  pd_set(&settings, 12000, 5500);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 120 && active; ++s) trace_second(25 - 0.18f * s, 25 + 0.18f * s);
  expect_trip("POLARITY_OR_PROBE_SWAP");
}
static void commissioning_limits_and_releases(void) {
  begin_trace(25, 25);
  unsigned ma = applied_current();
  CHECK(ma > 0 && ma <= 1500 && ma * 12000u <= 15000000u);
  for (unsigned s = 0; s < 4; ++s) trace_second(25, 25);
  CHECK(active && applied_current() <= 15000u / 12);
  for (unsigned s = 1; s <= 12; ++s) trace_second(25 + 0.15f * s, 25 - 0.2f * s);
  CHECK(active && applied_current() > 1500);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  for (unsigned s = 0; s < 3; ++s) trace_second(27, 23);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(applied_current() > 0 && applied_current() <= 15000u / 12);
}
static void reduced_power_restart(void) {
  CHECK(strcmp(send("SET 12000 5500"), "OK SET\r\n") == 0);
  begin_trace(30, 20);
  for (unsigned s = 1; s <= 120; ++s) trace_second(30 + s / 8.0f, 20 - s / 15.0f);
  CHECK(active && applied_current() == 5500);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(strcmp(send("SET 5000 2000"), "OK SET\r\n") == 0);
  follow_output();
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  float hot = 45, cold = 12;
  for (unsigned s = 0; s < 60 && active; ++s) {
    trace_second(hot, cold);
    hot = 33 + (hot - 33) * 0.988950f; /* tau = 90 s. */
    cold = 18 + (cold - 18) * 0.882497f; /* tau = 8 s. */
  }
  CHECK(active && running && !session.safety_latched && applied_current() == 2000);
  for (unsigned s = 0; s < 8; ++s) trace_second(hot + 0.25f * s, cold - 0.125f * s);
  CHECK(active && applied_current() == 2000);
}
static void warm_restart_opposing_trends(void) {
  begin_trace(41, 31);
  for (unsigned s = 1; s <= 22 && active; ++s) {
    unsigned ramp = s < 8 ? s : 8;
    trace_second(41 - 3.0f * ramp / 8, 31 + 4.0f * ramp / 8);
  }
  CHECK(active && running && !session.safety_latched);
  CHECK(applied_current() <= 15000u / 12);
  for (unsigned s = 0; s < 8; ++s) trace_second(38 + 0.25f * s, 35 - 0.125f * s);
  CHECK(active && applied_current() > 1500);
}
static void strong_airflow(void) {
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 120 && active; ++s)
    trace_second(25 + 0.0625f * (s < 16 ? s : 16), 25 - 0.25f * (s < 40 ? s : 40));
  CHECK(active && applied_current() > 1500);
  for (unsigned s = 0; s < 40 && active; ++s) trace_second(26 + 0.3f * s, 15);
  for (unsigned s = 0; s < 80 && active; ++s) {
    unsigned ramp = s < 30 ? s : 30;
    trace_second(37.7f - 0.2f * ramp, 15);
  }
  CHECK(active && applied_current() > 1500);
}
static void no_response_on_warm_start(void) {
  begin_trace(41, 31);
  for (unsigned s = 0; s < 76 && active; ++s) {
    CHECK(applied_current() <= 15000u / 12);
    trace_second(39, 32);
  }
  expect_trip("PROBE_DETACHED");
}
static void probes_freeze_after_commissioning(void) {
  begin_trace(23, 26);
  for (unsigned s = 0; s < 4; ++s) trace_second(25, 25);
  CHECK(active && applied_current() == pd_input_current_limit(&settings, input_mv, 12000));
  for (unsigned s = 0; s < 45 && active; ++s) trace_second(25, 25);
  expect_trip("PROBE_DETACHED");
}
static void converter_shutdown_cycles(void) {
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 12; ++s) trace_second(25 + 0.18f * s, 25 - 0.2f * s);
  CHECK(running && applied_current() > 1500);
  manual_output = true;
  for (unsigned i = 0; i < 180 && active; ++i) {
    hot_sample(27 * 16);
    cold_sample(23);
    follow_output();
    if (i % 25 < 5) adc_values[0] = adc_values[1] = 0;
    safety_tick(true);
  }
  expect_trip("OUTPUT_LOST");
}
static void collapsed_output(void) {
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 12; ++s) trace_second(25 + 0.18f * s, 25 - 0.2f * s);
  CHECK(running);
  manual_output = true;
  adc_values[0] = 25;
  adc_values[1] = 55;
  safety_seconds(2, 27, 23, true);
  expect_trip("OUTPUT_LOST");
}
static void output_present_while_off(void) {
  manual_output = true;
  adc_values[0] = 1489;
  adc_values[1] = 1713;
  safety_seconds(3, 25, 25, true);
  expect_trip("OUTPUT_PRESENT");
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
}
static void passive_tec_voltage_in_off(void) {
  manual_output = true;
  adc_values[1] = 228; /* About 1.6 V from a 25 C gradient, with zero current. */
  safety_seconds(3, 39, 14, true);
  CHECK(!active && fault == FAULT_NONE);
  adc_values[1] = 1713; /* An energized terminal exceeds the passive allowance. */
  safety_seconds(1, 39, 14, true);
  expect_trip("OUTPUT_PRESENT");
}
static void stuck_en_off_command(void) {
  adc_values[0] = adc_values[1] = 0;
  spin_up();
  hot_sample(25 * 16);
  cold_sample(25);
  en_override = 1;
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  expect_trip("DRIVER_EN_SENSE");
}
static void missing_en_during_run(void) {
  begin_trace(25, 25);
  en_override = 0;
  trace_second(26, 24);
  expect_trip("DRIVER_EN_SENSE");
}
static void reversal_across_zero_demand(void) {
  CHECK(strcmp(send("MODE TEMP"), "OK MODE\r\n") == 0);
  CHECK(strcmp(send("TARGET 10"), "OK TARGET\r\n") == 0);
  CHECK(strcmp(send("SET 5000 500"), "OK SET\r\n") == 0);
  begin_trace(30, 25);
  for (unsigned s = 0; s < 35; ++s)
    trace_second(30 + 0.25f * s, 25 - 0.1f * s);
  CHECK(running);
  bool saw_off = false, saw_reenabled = false;
  for (unsigned s = 0; s < 150 && active; ++s) {
    if (s % 30 == 0) CHECK(strcmp(send("TARGET 45"), "OK TARGET\r\n") == 0);
    if (s % 30 == 15) CHECK(strcmp(send("TARGET 10"), "OK TARGET\r\n") == 0);
    trace_second(38 - 0.08f * s, 22 + 0.08f * s);
    if (active && !running) saw_off = true;
    if (saw_off && running) saw_reenabled = true;
  }
  CHECK(saw_off && saw_reenabled);
  expect_trip("POLARITY_OR_PROBE_SWAP");
}
static void input_budget_tracks_pd_voltage(void) {
  adc_values[2] = 3333; /* About 21 V. */
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 12; ++s) trace_second(25 + 0.18f * s, 25 - 0.2f * s);
  CHECK(applied_current() == pd_input_current_limit(&settings, input_mv, 12000));
  adc_values[2] = 2880; /* About 18.14 V. */
  trace_second(27, 23);
  unsigned ma = applied_current();
  CHECK(running && ma > 500 && ma < 6000);
  CHECK(100ull * applied_voltage() * ma <= 85ull * (4100u * input_mv - 6000000u));
}
static void input_budget_uses_loaded_voltage(void) {
  CHECK(strcmp(send("SET 15000 4800"), "OK SET\r\n") == 0);
  adc_values[2] = 3175; /* About 20 V. */
  begin_trace(25, 25);
  manual_output = true;
  for (unsigned tick = 0; tick < 1500 && active; ++tick) {
    if (tick % 100 == 0) {
      float seconds = tick / 100u + 1;
      hot_sample((int16_t)((25 + 0.23f * seconds) * 16));
      cold_sample(25 - 0.2f * seconds);
    }
    unsigned ma = applied_current();
    adc_values[0] = (uint16_t)((ma * 4095u + 16499u) / 16500u);
    adc_values[1] = (uint16_t)((ma * 2u * 53235u + 372899u) / 372900u); /* 2 Ω load. */
    safety_tick(true);
  }
  CHECK(active && response.verified && applied_current() == 4800);
  CHECK(applied_voltage() >= 9600 && applied_voltage() < 15000);
  CHECK(100ull * applied_voltage() * applied_current() <= 85ull * (4100u * input_mv - 6000000u));
}
static void accepts_independent_ceilings(void) {
  CHECK(strcmp(send("SET 15000 6000"), "OK SET\r\n") == 0);
}
static void live_drive_writes_stay_within_budget(void) {
  adc_values[2] = 3175; /* About 20 V. */
  CHECK(strcmp(send("SET 15000 6000"), "OK SET\r\n") == 0);
  begin_trace(25, 25);
  const pd_drive high_voltage = {14100, 4550}, high_current = {10750, 6000};
  CHECK(apply_drive(high_voltage, now_ms));
  measured_mv = 14050;
  measured_ma = 4300;
  now_ms += READBACK_SETTLE_MS;
  CHECK(apply_drive(high_voltage, now_ms) && applied_current() == 4550);

  /* Lower REF across an MSB boundary with a larger LSB, holding ILIM
   * until the output drops. The stub observes every live byte write. */
  CHECK(apply_drive(high_current, now_ms) && applied_current() == 4550);
  now_ms += READBACK_SETTLE_MS;
  CHECK(apply_drive(high_current, now_ms) && applied_current() == 4550);
  measured_mv = 10650;
  CHECK(apply_drive(high_current, now_ms) && applied_current() == 6000);
  CHECK(apply_drive(high_voltage, now_ms) && applied_current() == 4550);
  CHECK(peak_live_ref_product * 100ull <= 752ull * 85u * (4100u * input_mv - 6000000u));
}
static void reserve_allows_645w_at_20v(void) {
  CHECK(pd_input_current_limit(&settings, 20000, 15000) == 4300);
}
static void continuous_low_drive(void) {
  if (!select_temperature("TARGET 20")) return;
  CHECK(strcmp(send("SET 2100 500"), "OK SET\r\n") == 0);
  cold_sample(21);
  run_cool();
  for (unsigned i = 0; i < 20; ++i) thermal_second(20.875f);
  CHECK(response.verified && running && applied_current() == 500);
  unsigned higher_mv = applied_voltage();
  thermal_second(20.0625f);
  thermal_second(20.0625f);
  unsigned lower_mv = applied_voltage();
  CHECK(running && applied_current() == 500 && lower_mv >= 800 && lower_mv < higher_mv);
  for (unsigned i = 0; i < 24; ++i) {
    now_ms += 1000;
    hot_sample(37 * 16);
    cold_sample(20.0625f);
    measured_mv = (uint16_t)applied_voltage();
    measured_ma = 150;
    check_output();
    if (!running) break;
  }
  CHECK(active && running && fault == FAULT_NONE && applied_current() == 500);
  measured_ma = 0; /* Voltage alone must not pass delivery at the floor. */
  now_ms += OUTPUT_BAD_MS;
  check_output();
  expect_trip("OUTPUT_LOST");
}
static void derated_defaults(void) {
  pd_settings defaults;
  pd_defaults(&defaults);
  CHECK(defaults.voltage_mv == 12000 && defaults.current_ma == 3000);
  CHECK(defaults.limits.hot_cutoff_cc == 5500);
}
static void saved_profile_always_requires_run(void) {
  power_on_reset(); /* Saved settings, blank journal. */
  adc_values[0] = adc_values[1] = 0;
  safety_seconds(6, 30, 25, true);
  CHECK(!active && !gpio_get(PD_PERMISSION_PIN));
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  trace_second(31, 24);
  power_on_reset(); /* Same policy after the first RUN and a real POR. */
  safety_seconds(6, 30, 25, true);
  CHECK(!active && !gpio_get(PD_PERMISSION_PIN));
}
static void tach_window_after_flash_erase(void) {
  adc_values[0] = adc_values[1] = 0;
  spin_up();
  for (unsigned i = 0; i < FLASH_SECTOR_SIZE / FLASH_PAGE_SIZE; ++i)
    CHECK(retain_fault(i % 2 ? FAULT_STOP : FAULT_RESET));
  while (now_ms - fan.sampled_at < 150) safety_tick(true);
  flash_erase_ms = 380;
  hot_sample(25 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(flash_erases == 1);
  trace_second(26, 24);
  CHECK(active && fan_ready());
}
static void fan_minimum_with_edge_quantization(void) {
  adc_values[0] = adc_values[1] = 0;
  for (unsigned ms = 0; ms < 4000; ++ms) {
    ++now_ms;
    gpio_put(PD_FAN_TACH_PIN, ms % 50 >= 25);
    /* A count at the window boundary can be one edge short of the mean. */
    if (ms % 501 == 0) poll_power();
  }
  CHECK(fan_ready());
  /* Replay the boundary count with one pulse falling outside the window. */
  fan.sampled_pulses = tach_pulses - 9;
  fan.sampled_raw_edges = tach_raw_edges - 9;
  fan.sampled_at = now_ms - 500;
  update_fan(now_ms, true);
  CHECK(fan_ready());
}
static void narrow_injected_fan_tach(void) {
  adc_values[0] = adc_values[1] = 0;
  for (unsigned ms = 0; ms < 4000; ++ms) {
    ++now_ms;
    gpio_put(PD_FAN_TACH_PIN, ms % 50 != 0); /* 20 Hz, 1 ms low. */
    if (ms % 10 == 0) poll_power();
  }
  CHECK(!fan_ready());
}
static void burst_injected_fan_tach(void) {
  adc_values[0] = adc_values[1] = 0;
  for (unsigned ms = 0; ms < 4000; ++ms) {
    ++now_ms;
    /* Ten plausible-width pulses at the head of each window, then silence. */
    gpio_put(PD_FAN_TACH_PIN, ms % 500 >= 100 || ms % 10 >= 5);
    if (ms % 10 == 0) poll_power();
  }
  CHECK(!fan_ready());
}
static void interlock_bounce_resets_driver(void) {
  begin_trace(30, 25);
  gpio_put(PD_INTERLOCK_PIN, true);
  CHECK(converter_registers[6] == 0x20);
  now_ms += 2;
  gpio_put(PD_INTERLOCK_PIN, false);
  safety_seconds(1, 31, 24, true);
  expect_trip("INTERLOCK_OPEN");
}

static void interlock_selftest_each_arm(void) {
  en_rise_delay_ms = 15;
  begin_trace(30, 25);
  CHECK(loop_test_pulses == 1 && !gpio_state[TEST_LOOP_TEST_PIN]);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  safety_seconds(1, 30, 25, true);
  CHECK(strcmp(send("MODE TEMP"), "OK MODE\r\n") == 0);
  CHECK(strcmp(send("TARGET 30"), "OK TARGET\r\n") == 0);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(active && !running && loop_test_pulses == 2 && !gpio_state[TEST_LOOP_TEST_PIN]);
  CHECK(strcmp(send("UNLOCK LIMITS"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("LIMITS HOT 45"), "ERR STOP_FIRST\r\n") == 0);
}

static void interlock_selftest_must_open(void) {
  loop_test_opens = false;
  safety_seconds(4, 30, 25, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[TEST_LOOP_TEST_PIN]);
  expect_trip("INTERLOCK_SELFTEST");
}

static void interlock_selftest_must_reclose(void) {
  loop_test_releases = false;
  safety_seconds(4, 30, 25, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[TEST_LOOP_TEST_PIN]);
  expect_trip("INTERLOCK_SELFTEST");
  safety_tick(true);
  expect_trip("INTERLOCK_SELFTEST");
}

static void interlock_selftest_must_clamp_en(void) {
  loop_test_en_stuck = true;
  safety_seconds(4, 30, 25, true);
  uint32_t started_at = now_ms;
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(now_ms - started_at <= 60 && !gpio_state[TEST_LOOP_TEST_PIN]);
  expect_trip("INTERLOCK_SELFTEST");
}

static void efuse_fault_while_qualified(void) {
  adc_values[2] = 0;
  gpio_put(TEST_EFUSE_FLT_PIN, false);
  safety_seconds(2, 30, 25, false);
  CHECK(!session.safety_latched);
  adc_values[2] = 3174;
  safety_seconds(4, 30, 25, true);
  expect_trip("INPUT_EFUSE");
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  gpio_put(TEST_EFUSE_FLT_PIN, true);
  begin_trace(30, 25);
  gpio_put(TEST_EFUSE_FLT_PIN, false);
  adc_values[2] = 0; /* A trip can collapse VBUS on the same poll. */
  safety_tick(false);
  expect_trip("INPUT_EFUSE");
}

static void hot_detaches_at_pilot_transition(void) {
  pd_set(&settings, 12000, 4000);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 12; ++s)
    trace_second(25 + s * 0.0625f, 25 - s / 6.0f);
  CHECK(response.verified && applied_current() == 4000);
  for (unsigned s = 1; s <= 40 && active; ++s)
    trace_second(25.625f, 23 - (s < 12 ? s : 12) * 0.875f);
  expect_trip("PROBE_DETACHED");
}

static void slow_detach_in_warm_enclosure(void) {
  pd_set(&settings, 12000, 4000);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 35; ++s) trace_second(25 + s * 23.0f / 35, 25 - s * 13.0f / 35);
  CHECK(response.verified && applied_current() == 4000);
  float hot = 48;
  for (unsigned s = 0; s < 180 && active; ++s) {
    trace_second(hot, 12);
    hot = 32 + (hot - 32) * 0.988950f; /* tau = 90 s. */
  }
  expect_trip("PROBE_DETACHED");
}

static void loaded_cc_commissioning(void) {
  for (unsigned ceiling = 12000; ceiling <= 15000; ceiling += 3000) {
    reset_fixture();
    pd_set(&settings, (uint16_t)ceiling, 4000);
    begin_trace(25, 25);
    manual_output = true;
    float sink = 25, hot = 25, cold = 25;
    for (unsigned tick = 0; tick < 4500 && active && !response.verified; ++tick) {
      unsigned ma = applied_current();
      follow_output();
      /* 2.1-ohm TEC in CC. Model a 0.15 C/W sink and probe lag. */
      unsigned mv = ma * 21u / 10u;
      adc_values[1] = (uint16_t)((mv * 53235u + 372899u) / 372900u);
      float watts = mv * ma / 1000000.0f;
      CHECK(watts <= 15.0f);
      if (tick % 100 == 0) {
        sink += (25 + 0.30f * watts - sink) / 90;
        hot += (sink - hot) / 15;
        cold += (25 - 3.0f * watts - cold) / 25;
        hot_sample((int16_t)(hot * 16 + 0.5f));
        cold_sample(cold < 12 ? 12 : cold);
      }
      safety_tick(true);
    }
    CHECK(active && response.verified && applied_current() == 4000);
  }
}

static void near_flat_probes_after_pilot(void) {
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 30; ++s)
    trace_second(25 + s * 0.8f / 30, 25 - s * 0.3f / 30);
  CHECK(response.verified && applied_current() > 4000);
  for (unsigned s = 0; s < 40 && active; ++s) trace_second(25.8f, 24.7f);
  expect_trip("PROBE_DETACHED");
}

static void fault_clears_oe_on_i2c(void) {
  begin_trace(30, 25);
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  expect_trip("OVERTEMP");
  CHECK(converter_registers[6] == TPS_MODE_OFF);

  begin_trace(30, 25);
  unsigned writes = mode_off_writes;
  i2c_ok = false;
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  expect_trip("OVERTEMP");
  CHECK(mode_off_writes == writes + 1);
}

static void low_power_commissioning(void) {
  pd_set(&settings, 2100, 500);
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 46 && active; ++s)
    trace_second(25 + s * 0.125f / 46, 25 - s * 0.6f / 46);
  CHECK(active && response.verified && applied_current() == 500);
}

static void low_power_flat_probes(void) {
  pd_set(&settings, 2100, 500);
  begin_trace(25, 25);
  safety_seconds(46, 25, 25, true);
  expect_trip("PROBE_DETACHED");
}

static void status_and_target_limits(void) {
  CHECK(strstr(send("STATUS"), "\"limits\":{\"unlocked\":0") != NULL);
  CHECK(strcmp(send("LIMITS HOT 55.01"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS TEMP 12 52"), "ERR COMMAND_OR_LIMITS\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS HOT 85"), "OK LIMITS\r\n") == 0);
  CHECK(strstr(send("STATUS"), "\"limits\":{\"unlocked\":1,\"hot_cutoff_cc\":8500") != NULL);
  CHECK(strcmp(send("TARGET 50"), "OK TARGET\r\n") == 0);
  CHECK(strcmp(send("TARGET 50.01"), "OK TARGET CLAMPED 50.00\r\n") == 0);
  CHECK(strcmp(send("LIMITS TEMP -5.25 35"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("TARGET -6"), "OK TARGET CLAMPED -5.25\r\n") == 0);
}

static void runtime_temperature_limits(void) {
  CHECK(strcmp(send("LIMITS HOT 45"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS TEMP 15 35"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS COLD 12 40"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("TARGET 10"), "OK TARGET CLAMPED 15.00\r\n") == 0);
  run_cool();
  hot_sample(46 * 16);
  check_output();
  CHECK(!running && fault == FAULT_OVERTEMP);
}

static void runtime_fan_requirement(void) {
  CHECK(strcmp(send("LIMITS FAN OFF"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS FAN OFF"), "OK LIMITS\r\n") == 0);
  safety_seconds(1, 35, 25, false);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!active && loop_test_pulses == 0);
  safety_seconds(4, 35, 25, false);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(running && loop_test_pulses == 1);
  CHECK(strcmp(send("UNLOCK LIMITS"), "ERR STOP_FIRST\r\n") == 0);
  now_ms += 2001;
  check_output();
  expect_trip("HOT_SENSOR");
}

static void runtime_pilot_limits(void) {
  CHECK(strcmp(send("LIMITS PILOT 1000 10000"), "OK LIMITS\r\n") == 0);
  run_cool();
  CHECK(programmed_ma <= 1000);
  CHECK(strcmp(send("LIMITS PILOT 2000 15000"), "ERR STOP_FIRST\r\n") == 0);
}

static void runtime_cold_limits(void) {
  CHECK(strcmp(send("LIMITS TEMP 10 35"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS COLD 12 40"), "OK LIMITS\r\n") == 0);
  begin_trace(35, 25);
  trace_second(35, 41);
  expect_trip("COLD_OVERTEMP");
  safety_seconds(3, 35, 11, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  expect_trip("COLD_FLOOR");
}

static void runtime_fan_window(void) {
  spin_up();
  CHECK(strcmp(send("LIMITS FAN REQUIRED 1800 4400"), "OK LIMITS\r\n") == 0);
  CHECK(!fan_ready());
  safety_seconds(3, 35, 25, true); /* 1500 RPM. */
  CHECK(!fan_ready());
  CHECK(strcmp(send("LIMITS FAN REQUIRED 1000 2000"), "OK LIMITS\r\n") == 0);
  safety_seconds(3, 35, 25, true);
  CHECK(fan_ready());
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void runtime_fan_any_still_needs_tach(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS FAN ANY"), "OK LIMITS\r\n") == 0);
  safety_seconds(4, 35, 25, false);
  CHECK(!fan_ready());
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  for (unsigned ms = 0; ms < 3000; ms += 10) {
    now_ms += 10;
    gpio_put(PD_FAN_TACH_PIN, ms % 750 >= 375); /* 40 RPM, one pulse per 750 ms. */
    poll_power();
  }
  CHECK(fan_ready());
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  for (unsigned tick = 0; tick < 55; ++tick) safety_tick(false);
  CHECK(active); /* Allow a full pulse timeout after the RUN flash write. */
  safety_seconds(2, 35, 25, false);
  expect_trip("FAN_FAULT");
}

static void runtime_small_pilot_and_response(void) {
  CHECK(strcmp(send("LIMITS PILOT 500 2000"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS RESPONSE 24 24 2 8 10 20 35"), "OK LIMITS\r\n") == 0);
  begin_trace(25, 25);
  CHECK(programmed_ma == 500 && programmed_ref == pd_reference_code(4000));
  safety_seconds(12, 26, 24, true);
  CHECK(active && !response.verified);
  trace_second(26.5, 24);
  CHECK(response.verified && programmed_ma > 500);
}

static void runtime_response_timeout(void) {
  CHECK(strcmp(send("LIMITS RESPONSE 12 16 2 8 10 10 10"), "OK LIMITS\r\n") == 0);
  begin_trace(25, 25);
  safety_seconds(11, 25, 25, true);
  expect_trip("PROBE_DETACHED");
}

static void runtime_detachment_threshold(void) {
  CHECK(strcmp(send("LIMITS DETACH 64 32 32 8 12 4 48"), "OK LIMITS\r\n") == 0);
  begin_trace(25, 25);
  for (unsigned s = 0; s < 5 && active; ++s) trace_second(35, 24);
  CHECK(active && response.verified);
  for (unsigned s = 0; s < 4 && active; ++s) trace_second(31, 24);
  expect_trip("PROBE_DETACHED");
}

static void override_electrical_settings(void) {
  CHECK(strcmp(send("SET 15965 6350"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK BUDGET OFF"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("SET 15965 6350"), "OK SET\r\n") == 0);
  CHECK(settings.voltage_mv == 15965 && settings.current_ma == 6350);
  CHECK(strcmp(send("SET 900 100"), "OK SET\r\n") == 0);
  CHECK(settings.voltage_mv == 900 && settings.current_ma == 100);
  CHECK(strcmp(send("SET 65000 65000"), "OK SET\r\n") == 0);
  CHECK(settings.voltage_mv == 15965 && settings.current_ma == 6350);
  CHECK(strstr(send("STATUS"), "\"overrides\":[\"set\"]") != NULL);
  CHECK(strcmp(send("LOCK LIMITS"), "ERR RESTORE_SAFE_LIMITS\r\n") == 0);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  CHECK(saved_settings.voltage_mv == 15965 && saved_settings.current_ma == 6350);
}

static void override_budget_and_pilot(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK BUDGET OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PILOT OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("SET 15000 6000"), "OK SET\r\n") == 0);
  run_cool();
  CHECK(running && applied_current() == 6000 && programmed_ref == pd_reference_code(15000));
  CHECK(strstr(send("STATUS"), "\"budget\":0") != NULL);
}

static void override_pd_and_interlock_test(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS PD 14000 17000"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PD-FAULT OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK INTERLOCK-TEST OFF"), "OK LIMITS\r\n") == 0);
  adc_values[2] = 2400; /* About 15.1 V. */
  gpio_put(PD_PD_FAULT_PIN, true);
  loop_test_opens = false;
  safety_seconds(4, 30, 25, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(running && loop_test_pulses == 0);
  gpio_put(PD_INTERLOCK_PIN, true);
  safety_seconds(1, 30, 25, true);
  expect_trip("INTERLOCK_OPEN");
}

static void override_output_checks(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK OUTPUT-PRESENT OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK DELIVERY OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK DRIVER-FAULT OFF"), "OK LIMITS\r\n") == 0);
  manual_output = true;
  adc_values[1] = 800;
  safety_seconds(4, 30, 25, true);
  CHECK(fault == FAULT_NONE);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  adc_values[0] = adc_values[1] = 0;
  gpio_put(PD_DRIVER_FAULT_PIN, false);
  converter_registers[7] = TPS_FATAL_STATUS;
  safety_seconds(2, 30, 25, true);
  CHECK(running && fault == FAULT_NONE);
}

static void override_thermal_checks(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK HOT-CUTOFF OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK COLD-CUTOFF OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK COLD-FLOOR OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PROBES OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK RESPONSE OFF"), "OK LIMITS\r\n") == 0);
  spin_up();
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0); /* Both probes are missing. */
  safety_seconds(3, 60, 55, true);
  safety_seconds(3, 60, 5, true);
  CHECK(running && fault == FAULT_NONE);
}

static void override_budget_parameters(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS BUDGET 5100 2000 90"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PILOT OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("SET 15965 6350"), "OK SET\r\n") == 0);
  run_cool();
  CHECK(running && applied_current() == 5900 && programmed_ref == 2047);
  CHECK(!response.verified);
  CHECK(strstr(send("STATUS"), "\"commissioning\":0") != NULL);
  CHECK(strstr(send("STATUS"), "\"overrides\":[\"set\",\"budget\"]") != NULL);
  /* Bypassing the pilot leaves the enabled thermal response check active. */
  safety_seconds(76, 35, 25, true);
  expect_trip("PROBE_DETACHED");
}

static void override_probe_age_keeps_temp_feedback(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PROBES OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK RESPONSE OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS PROBES 5000 3"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("MODE TEMP"), "OK MODE\r\n") == 0);
  spin_up();
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(fault == FAULT_COLD_SENSOR);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  for (unsigned tick = 0; tick < 250; ++tick) safety_tick(true);
  CHECK(active && fault == FAULT_NONE);
  for (unsigned tick = 0; tick < 250; ++tick) safety_tick(true);
  expect_trip("COLD_SENSOR");
}

static void override_power_on_run(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK AUTOSTART ON"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS FAN ANY"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  power_on_reset();
  CHECK(pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &settings));
  CHECK(!active && !gpio_get(PD_PERMISSION_PIN));
  safety_seconds(5, 30, 25, true);
  CHECK(active && running);
  power_on_reset();
  safety_seconds(5, 30, 25, true);
  CHECK(running); /* A later clean cold boot also resumes the saved profile. */
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  power_on_reset();
  safety_seconds(5, 30, 25, true);
  CHECK(!active && fault == FAULT_STOP);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  kill();
  restore_session(true);
  safety_seconds(5, 30, 25, true);
  CHECK(!active && fault == FAULT_RESET);
}

static jmp_buf foreground_slice, supervisor_slice;

static void end_firmware_slice(uint32_t delay) {
  if (delay != 1 && delay != 10) return;
  if (test_core == 1) longjmp(supervisor_slice, 1);
  longjmp(foreground_slice, 1);
}

static void run_core1_slice(void (*entry)(void)) {
  test_core = 1;
  if (!setjmp(supervisor_slice)) entry();
  test_core = 0;
}

static void usb_and_safety_have_separate_cores(void) {
  adc_values[3] = 4095; /* PROGRAM connected. */
  adc_core_mask = usb_core_mask = watchdog_core_mask = 0;
  launch_core1 = run_core1_slice;
  on_sleep = end_firmware_slice;
  if (!setjmp(foreground_slice)) firmware_main();
  on_sleep = NULL;
  launch_core1 = NULL;
  CHECK(adc_core_mask == (1u << 1));
  CHECK(usb_core_mask == (1u << 0));
  CHECK(watchdog_core_mask == (1u << 1));
  CHECK(setup_core_mask == (1u << 0) && loop_core_mask == (1u << 0));
}

static void user_requests_share_usb_validation(void) {
  pd_user_status status;
  CHECK(!pd_user_set(16000, 6500));
  CHECK(strcmp(send("SET 16000 6500"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(pd_user_set(12000, 3250));
  CHECK(pd_user_temp_mode(true));
  CHECK(strcmp(send("LIMITS TEMP 12 30"), "OK LIMITS\r\n") == 0);
  CHECK(!pd_user_target(PD_PROBE_MAX_CC + 1));
  CHECK(pd_user_target(500));
  CHECK(pd_user_read_status(&status));
  CHECK(status.set_mv == 12000 && status.limit_ma == 3250 && status.temp_mode);
  CHECK(status.target_centi_c == 1200 && !status.active && !status.hot_valid);
  CHECK(!pd_user_start() && !gpio_state[PD_PERMISSION_PIN]);

  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(pd_user_set(UINT16_MAX, UINT16_MAX));
  CHECK(pd_user_read_status(&status));
  CHECK(status.set_mv == PD_MAX_REF_MV && status.limit_ma == PD_MAX_REF_MA);

  spin_up();
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(pd_user_start() && gpio_state[PD_PERMISSION_PIN]);
  CHECK(!pd_user_set(12000, 3250) && !pd_user_temp_mode(false));
  CHECK(pd_user_target(4500));
  CHECK(pd_user_read_status(&status));
  CHECK(status.active && status.pd_ready && status.fan_ready && status.target_centi_c == 3000);
  CHECK(status.hot_valid && status.hot_sixteenths_c == 35 * 16 && strcmp(status.fault, "NONE") == 0);
  CHECK(pd_user_stop() && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(pd_user_read_status(&status) && !status.active && strcmp(status.fault, "STOP") == 0);
}

static void supervisor_without_core0(unsigned ticks) {
  test_core = 1;
  for (unsigned i = 0; i < ticks; ++i) {
    advance_power_fixture(true);
    hot_sample(35 * 16);
    cold_sample(25);
    supervise_once();
  }
  test_core = 0;
}

static void core0_stall_keeps_supervisor_running(void) {
  run_cool();
  core0_alive();
  flash_lockout_available = false;
  adc_core_mask = watchdog_core_mask = 0;
  supervisor_without_core0(CORE0_STALL_MS / 10 - 1);
  CHECK(active && gpio_state[PD_PERMISSION_PIN]);
  supervisor_without_core0(1);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(fault == FAULT_CORE0_STALL && scratch_fault(false) == FAULT_CORE0_STALL);
  CHECK(journal.record.code == FAULT_RESET);
  watchdog_core_mask = 0;
  supervisor_without_core0(1);
  CHECK(adc_core_mask == (1u << 1) && watchdog_core_mask == (1u << 1));
  CHECK(strstr(send("STATUS"), "\"fault\":\"CORE0_STALL\"") != NULL);
  CHECK(strcmp(send("CLEAR"), "ERR RUN_REQUIRED\r\n") == 0);
  flash_lockout_available = true;
  restore_session(true);
  CHECK(fault == FAULT_CORE0_STALL && journal.record.code == FAULT_CORE0_STALL);
}

static void core0_stall_disarms_idle_temp(void) {
  spin_up();
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(pd_user_temp_mode(true) && pd_user_target(3000) && pd_user_start());
  CHECK(active && !running && !gpio_state[PD_PERMISSION_PIN]);
  core0_alive();
  supervisor_without_core0(CORE0_STALL_MS / 10);
  CHECK(!active && session.safety_latched && fault == FAULT_CORE0_STALL);
}

static void heartbeat_override_persists_and_keeps_other_checks(void) {
  CHECK(strcmp(send("LIMITS CHECK CORE0-STALL OFF"), "ERR UNLOCK_LIMITS\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK CORE0-STALL OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LOCK LIMITS"), "ERR RESTORE_SAFE_LIMITS\r\n") == 0);
  CHECK(strstr(send("STATUS"), "\"core0-stall\":0") != NULL);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  pd_defaults(&settings);
  CHECK(pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &settings));
  CHECK(!pd_check_enabled(&settings, PD_CHECK_CORE0_STALL));
  run_cool();
  supervisor_without_core0(CORE0_STALL_MS / 10 + 1);
  CHECK(active && gpio_state[PD_PERMISSION_PIN]);
  hot_sample(56 * 16);
  test_core = 1;
  supervise_once();
  test_core = 0;
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN] && fault == FAULT_OVERTEMP);
}


/* The USB commands and GPIO checks describe the development board contract. */
static void charger_fixture(unsigned volts, unsigned current_code, unsigned offer_register) {
  adc_values[2] = (uint16_t)(volts * 1000u * 4095u * 22u / (3300u * 172u));
  memset(pd_registers, 0, sizeof pd_registers);
  pd_registers[0] = (uint8_t)(((offer_register - 1u) << 4) | current_code);
  pd_registers[1] = 0x48; /* Attached, PD success. */
  pd_registers[2] = 0x8A; /* 5 V / 3 A available. */
  pd_registers[offer_register] = (uint8_t)(0x80 | current_code);
}

static void development_pd_budget(void) {
  const struct { unsigned volts, code, reg; const char *status; } chargers[] = {
    {20, 7, 7, "PD: 45 W charger (20.0 V 2.25 A), TEC limited to 36.6 W"},
    {20, 10, 7, "PD: 60 W charger (20.0 V 3.00 A), TEC limited to 49.8 W"},
    {20, 15, 7, "PD: 100 W charger (20.0 V 5.00 A), TEC limited to 85.0 W"},
    {9, 10, 3, "PD: 27 W charger (9.0 V 3.00 A), TEC limited to 20.8 W"},
    {15, 10, 5, "PD: 45 W charger (15.0 V 3.00 A), TEC limited to 36.6 W"},
  };
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS FAN OFF"), "OK LIMITS\r\n") == 0);
  for (unsigned i = 0; i < count_of(chargers); ++i) {
    charger_fixture(chargers[i].volts, chargers[i].code, chargers[i].reg);
    safety_seconds(3, 30, 25, false);
    CHECK(strstr(send("STATUS"), chargers[i].status) != NULL);
  }
}

static void development_weak_charger(void) {
  charger_fixture(5, 10, 2);
  safety_seconds(3, 30, 25, false);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "charger too weak") != NULL);
  memset(pd_registers, 0, sizeof pd_registers); /* Legacy USB supply. */
  pd_registers[1] = 0x44;
  safety_seconds(3, 30, 25, false);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "charger too weak") != NULL);
}

static void development_run_without_interlock(void) {
  charger_fixture(20, 15, 7);
  loop_test_opens = false;
  spin_up();
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(5, 35, 25, true);
  CHECK(running && applied_current() > 1500);
  CHECK(loop_test_pulses == 0);
}

static void development_temp_heats(void) {
  charger_fixture(20, 15, 7);
  spin_up();
  CHECK(select_temperature("TARGET 30"));
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(3, 35, 25, true);
  CHECK(gpio_state[11] && gpio_state[14] && applied_current() > 0);
}

static void development_direction_waits_for_zero(void) {
  charger_fixture(20, 15, 7);
  spin_up();
  CHECK(select_temperature("TARGET 20"));
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(3, 35, 25, true);
  CHECK(!gpio_state[11] && applied_current() >= 50);
  CHECK(strcmp(send("TARGET 35"), "OK TARGET\r\n") == 0);
  manual_output = true;
  adc_values[0] = 25; /* About 100 mA despite the zero current request. */
  safety_seconds(3, 35, 25, true);
  CHECK(!gpio_state[11]);
  adc_values[0] = 0;
  for (unsigned tick = 0; tick < 10; ++tick) safety_tick(true);
  CHECK(!gpio_state[11]);
  safety_seconds(2, 35, 25, true);
  CHECK(gpio_state[11] && gpio_state[14]);
}

typedef struct { const char *name; void (*check)(void); } scenario;

int main(void) {
  const scenario tests[] = {
    {"STOP reports converter write failure", stop_bus_failure},
    {"fresh probes do not start a saved profile", idle_with_fresh_probes},
    {"RUN requires a fresh HOT sample", run_requires_fresh_hot_sample},
    {"overtemperature latches output off", overtemperature},
    {"an overheated HOT probe blocks RUN", hot_start},
    {"invalid or stale HOT sample latches off", invalid_or_stale_hot_sample},
    {"brief current noise leaves output running", adc_noise},
    {"sustained excess trips both ADC windows", sustained_adc_excess},
    {"watchdog reset retains the fault reason", retained_fault_reason},
    {"temperature PI converges after saturation and respects slew and power ceilings", thermal_control},
    {"temperature mode latches invalid and stale COLD readings", thermal_cold_fault},
    {"live current readback mismatch latches the BUS fault", thermal_live_readback},
    {"v1 profile loads in FIXED and saves as v5", legacy_profile_loads_fixed},
    {"saved TEMP ceilings cap explicit RUN", saved_temperature_profile},
    {"STATUS sends a complete JSON line with long probe ages", status_fits},
    {"reversed TEC or swapped probes latch output off", reversed_thermal_response},
    {"valid but detached HOT probe latches output off", detached_hot_probe},
    {"commissioning counts only measured energy", pilot_requires_measured_energy},
    {"COLD overtemperature latches output off in FIXED", cold_overtemperature},
    {"FIXED requires a valid COLD probe at startup and in operation", fixed_requires_cold_probe},
    {"explicit RUN requires fan tach", fan_required_at_start},
    {"fan stall during operation latches output off", stalled_fan},
    {"a qualifying interlock opening between polls latches", interlock_open_between_polls},
    {"TARGET reports clamping to the 10 C floor", minimum_target},
    {"USB STOP survives POR with all watchdog scratch cleared", stop_survives_por},
    {"protective fault survives POR, CLEAR and PD reattachment", fault_survives_por},
    {"retired fault code retains the restart inhibit", retired_fault_survives_por},
    {"NC interlock opening kills immediately and requires USB rearm", open_interlock},
    {"HOT detachment after the initial check is detected", late_hot_detach},
    {"warm restart tolerates modest HOT cooldown", warm_restart},
    {"TEMP cools a warm load even while COLD is warmer than HOT", warm_load},
    {"inverted trend trips within three seconds of commissioning", reversed_trips_early},
    {"tach chatter cannot satisfy fan supervision", tach_noise},
    {"FIXED latches off below the default COLD floor", cold_floor},
    {"a torn trip record leaves the pre-enable reboot inhibit intact", interrupted_output_is_inhibited},
    {"journal rollover and repeated STOP preserve the latest committed state", journal_rollover},
    {"PD returns while the MCU remains powered without rearming output", reattach_after_active_pd_loss},
    {"HOT stuck under increased drive is detected after startup", late_hot_stuck_after_increased_drive},
    {"a 600 RPM fan qualifies", quiet_fan},
    {"subambient opt-in applies after unlock and persists only on SAVE", cold_floor_opt_in_persists_on_save},
    {"Gemini CASE1 detached HOT warms in exhaust", detached_warming_in_exhaust},
    {"Gemini CASE2 flat desk probes at 66 W request", flat_bench_probes},
    {"Codex flat desk probes with a high-power profile", flat_bench_probes_high_power},
    {"Gemini CASE3 detached HOT and slow COLD plate", detached_with_slow_cold_plate},
    {"Gemini CASE4 detached HOT cools with 60 s time constant", slow_mid_run_detach},
    {"Gemini CASE5 slow reversal", slow_reversed_tec},
    {"every RUN commissions at limited power before full drive", commissioning_limits_and_releases},
    {"Claude R2 reduced-power restart stays armed", reduced_power_restart},
    {"warm restart tolerates opposite initial trends", warm_restart_opposing_trends},
    {"strong airflow allows commissioning on a small HOT rise", strong_airflow},
    {"warm start with no verified response times out", no_response_on_warm_start},
    {"flat coincident readings at full power trip after commissioning", probes_freeze_after_commissioning},
    {"intermittent converter shutdown is detected", converter_shutdown_cycles},
    {"collapsed voltage and current trip during RUN", collapsed_output},
    {"energized output while OFF latches and blocks RUN", output_present_while_off},
    {"OFF accepts passive TEC voltage and detects excess", passive_tec_voltage_in_off},
    {"stuck-high converter EN blocks RUN", stuck_en_off_command},
    {"missing converter EN during RUN latches", missing_en_during_run},
    {"thermal reversal is tracked across zero TEMP demand", reversal_across_zero_demand},
    {"input voltage droop derates the applied current limit", input_budget_tracks_pd_voltage},
    {"valid loaded voltage allows a lower REF and higher ILIM within budget", input_budget_uses_loaded_voltage},
    {"SET accepts independent 15 V and 6 A ceilings", accepts_independent_ceilings},
    {"each live REF and ILIM write stays within the power budget", live_drive_writes_stay_within_budget},
    {"fan and logic reserve leaves at least 64.5 W at 20 V", reserve_allows_645w_at_20v},
    {"positive sub-floor demand tapers REF with output continuously enabled", continuous_low_drive},
    {"blank profile defaults to 36 W and 55 C HOT", derated_defaults},
    {"Claude R1 saved profile requires RUN at every boot", saved_profile_always_requires_run},
    {"flash rollover does not poison the tach window", tach_window_after_flash_erase},
    {"600 RPM accepts one edge of quantization", fan_minimum_with_edge_quantization},
    {"20 Hz narrow injected tach cannot qualify", narrow_injected_fan_tach},
    {"tach pulses bunched into bursts cannot qualify", burst_injected_fan_tach},
    {"interlock self-test runs before each arm including zero TEMP demand", interlock_selftest_each_arm},
    {"interlock self-test must open the loop", interlock_selftest_must_open},
    {"interlock self-test must see the loop close again", interlock_selftest_must_reclose},
    {"interlock self-test refuses an EN clamp failure", interlock_selftest_must_clamp_en},
    {"eFuse fault latches from qualified PD even when the rail drops", efuse_fault_while_qualified},
    {"P1 HOT detachment at the pilot-to-full-power transition", hot_detaches_at_pilot_transition},
    {"P2 slow HOT detachment toward warm ambient", slow_detach_in_warm_enclosure},
    {"P3 loaded CC pilot commissions at 12 V and 15 V ceilings", loaded_cc_commissioning},
    {"P4 flat probes 1.1 C apart at sustained high power", near_flat_probes_after_pilot},
    {"P5 2 ms loop bounce resets the converter and reports an interlock", interlock_bounce_resets_driver},
    {"P6 thermal fault attempts to clear OE over I2C", fault_clears_oe_on_i2c},
    {"P7 minimum-power profile commissions with small directional changes", low_power_commissioning},
    {"minimum-power profile rejects flat probe readings", low_power_flat_probes},
    {"STATUS exposes unlocked limits and TARGET clamps at both signed bounds", status_and_target_limits},
    {"USB temperature limits apply to target clamping and output shutdown", runtime_temperature_limits},
    {"Fan supervision can be disabled explicitly with the interlock proof test still required", runtime_fan_requirement},
    {"Commissioning obeys runtime pilot limits and rejects changes while active", runtime_pilot_limits},
    {"COLD cutoff and FIXED floor use the selected limits", runtime_cold_limits},
    {"A new REQUIRED tach window invalidates the old qualification", runtime_fan_window},
    {"ANY accepts out-of-window tach and trips when pulses stop", runtime_fan_any_still_needs_tach},
    {"A small pilot power limit reduces REF and honors the configured response", runtime_small_pilot_and_response},
    {"An unresponsive pilot trips at the configured timeout", runtime_response_timeout},
    {"A configured HOT drop trips the powered detachment monitor", runtime_detachment_threshold},
    {"unlocked SET reaches the TPS55289 register bounds and saves", override_electrical_settings},
    {"budget and commissioning pilot can be bypassed independently", override_budget_and_pilot},
    {"PD window and fault gating can change and the interlock proof can be skipped", override_pd_and_interlock_test},
    {"delivery, converter fault, and off-state voltage checks can be disabled", override_output_checks},
    {"FIXED can run without probes or software thermal cutoffs", override_thermal_checks},
    {"a saved profile can opt into RUN after boot qualification", override_power_on_run},
    {"a custom budget applies at DAC full scale without bypassing thermal response", override_budget_parameters},
    {"a custom freshness threshold keeps the COLD feedback requirement in TEMP", override_probe_age_keeps_temp_feedback},
    {"USB is serviced on core0 while ADC and watchdog run on core1", usb_and_safety_have_separate_cores},
    {"user requests use the same mailbox validation as USB", user_requests_share_usb_validation},
    {"core0 stall deasserts permission while core1 keeps polling and feeding the watchdog", core0_stall_keeps_supervisor_running},
    {"core0 stall disarms TEMP even at zero demand", core0_stall_disarms_idle_temp},
    {"heartbeat override persists and core1 still enforces the other checks", heartbeat_override_persists_and_keeps_other_checks},
  };
  const scenario expected_failures[] = {
    {"charger offers determine the TEC power budget", development_pd_budget},
    {"5 V-only and legacy sources report a weak charger and keep TEC off", development_weak_charger},
    {"RUN needs no interlock, proof test or commissioning", development_run_without_interlock},
    {"TEMP heats below its target", development_temp_heats},
    {"TEMP reversal waits for measured zero current", development_direction_waits_for_zero},
  };
  unsigned failed = 0, reproduced = 0;
  for (unsigned i = 0; i < count_of(tests) + count_of(expected_failures); ++i) {
    bool expected = i >= count_of(tests);
    scenario test = expected ? expected_failures[i - count_of(tests)] : tests[i];
    reset_fixture();
    passed = true;
    test.check();
    printf("%s %s", expected ? (passed ? "XPASS" : "XFAIL") : (passed ? "PASS" : "FAIL"), test.name);
    if (!passed) printf(" (fault %s)", fault_names[fault]);
    putchar('\n');
    reproduced += expected && !passed;
    failed += passed == expected;
  }
  printf("%zu scenarios, %u failed, %u expected failures\n", count_of(tests) + count_of(expected_failures), failed, reproduced);
  return failed != 0;
}
