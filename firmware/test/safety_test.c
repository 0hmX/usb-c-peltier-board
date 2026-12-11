#include <setjmp.h>
#include <stdio.h>
#include <string.h>
#include "pico_sdk_stub.h"

/* Exercise the application paths, including the actual STATUS and STOP replies. */
#define main firmware_main
#include "../src/main.c"
#include "../src/husb238.c"
#undef main

void pd_onewire_init(unsigned pin) { (void)pin; }
static pd_temp_status missing_probe(unsigned pin) { (void)pin; return PD_TEMP_MISSING; }
const pd_temp_bus pd_onewire_bus = {.reset = missing_probe};
void pd_usb_identity_init(void) {}

static bool passed, manual_output;
static void follow_output(void);
static void charger_fixture(unsigned volts, unsigned current_code, unsigned offer_register);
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
  memset(gpio_state, 0, sizeof gpio_state);
  gpio_state[PD_DRIVER_FAULT_PIN] = true;
  gpio_state[TEST_EFUSE_FLT_PIN] = true;
  en_rise_delay_ms = bridge_enable_edges = mode_off_writes = 0;
  gpio_state[PD_FAN_TACH_PIN] = true;
  tach_pulses = tach_raw_edges = tach_fall_us = tach_rise_us = tach_gaps = 0;
  tach_has_fall = tach_has_rise = tach_valid_fall = false;
  fan.sampling = false;
  fan.good_windows = 0;
  output_checked_at = output_changed_at = permission_changed_at = output_bad_ms = output_last_bad_at = 0;
  permission = manual_output = pd_qualified = input_fault_seen = false;
  flash_valid = true;
  saved_offset = saved_generation = 0;
  memset(flash_data, 0xFF, sizeof flash_data);
  flash_programs = flash_erases = flash_erase_ms = 0;
  en_override = -1;
  flash_program_bytes = FLASH_PAGE_SIZE;
  gpio_init_safe();
  bridge_disabled_at = bridge_enabled_at = direction_changed_at = 0;
  unsafe_direction_change = false;
  memset(converter_registers, 0, sizeof converter_registers);
  pd_i2c_ok = pd_auto_contract = true;
  pd_requests = 0;
  power = (pd_power){.scan_at = now_ms};
  charger_fixture(20, 15, 7);
  memset(live_writes, 0, sizeof live_writes);
  peak_live_ref_product = 0;
  i2c_ok = true;
  corrupt_live_current_readback = false;
  adc_values[0] = adc_values[1] = 0;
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

static void wait_for_discharge(void) {
  for (unsigned i = 0; i < 100 && discharge.active; ++i) safety_tick(true);
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
}

static void spin_up(void) {
  for (unsigned tick = 0; tick <= 310; ++tick) safety_tick(true);
  CHECK(fan_ready());
}

static void run_cool(void) {
  wait_for_discharge();
  if (!fan_ready()) spin_up();
  follow_output();
  hot_sample(35 * 16);
  if (!pd_temp_fresh(&cold_sensor, now_ms)) cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  if (settings.mode == PD_MODE_FIXED) safety_seconds(13, 35, 25, true);
}

static void stop_bus_failure(void) {
  run_cool();
  i2c_ok = false;
  CHECK(strcmp(send("STOP"), "ERR STOP_BUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !running);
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
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
  hot_sample(35 * 16);
  now_ms += 2001;
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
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
  CHECK(!running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
  CHECK(strcmp(send("RUN"), "ERR OUTPUT_DISCHARGING\r\n") == 0);
  run_cool();
  CHECK(running && fault == FAULT_NONE && flash_programs == 0);
}

static void hot_start(void) {
  safety_seconds(4, 71, 25, true);
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void invalid_or_stale_hot_sample(void) {
  run_cool();
  hot_sensor.valid = false;
  hot_sensor.status = PD_TEMP_CRC;
  check_output();
  CHECK(!running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"HOT_SENSOR\"") != NULL);

  run_cool();
  now_ms = hot_sensor.sampled_at + 2001;
  cold_sample(25);
  check_output();
  CHECK(!running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"HOT_SENSOR\"") != NULL);
}

static void current_sample(uint16_t raw) {
  now_ms += 10;
  adc_values[0] = raw;
  measurement_ok = measure();
  if (running) check_output();
}

static void adc_noise(void) {
  /* Isolate the ADC limit check at 6 A from the charger budget. */
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK BUDGET OFF"), "OK LIMITS\r\n") == 0);
  run_cool();
  safety_seconds(3, 37, 25, true);
  CHECK(applied_current() == 6000);
  for (unsigned i = 0; i < 8; ++i) current_sample(1365); /* About 5500 mA. */
  for (unsigned i = 0; i < 3; ++i) current_sample(1651); /* About 6652 mA. */
  for (unsigned i = 0; i < 8; ++i) current_sample(1365);
  CHECK(running);
}

static void sustained_adc_excess(void) {
  const uint16_t sustained_current = 1700; /* About 6850 mA. */
  /* Isolate the ADC limit check at 6 A from the charger budget. */
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK BUDGET OFF"), "OK LIMITS\r\n") == 0);
  run_cool();
  safety_seconds(3, 37, 25, true);
  CHECK(applied_current() == 6000);
  limit_samples = 0;
  limit_mv_sum = limit_ma_sum = 0;
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(running);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(1365);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(running);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(!running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"LIMIT\"") != NULL);
}

static unsigned applied_current(void) {
  return gpio_state[PD_PERMISSION_PIN] && (converter_registers[6] & 0x80u)
         ? (converter_registers[2] & 0x7Fu) * 50u : 0u;
}

static void cold_overtemperature(void) {
  begin_trace(35, 50);
  trace_second(35, 50);
  CHECK(running);
  cold_sample(50.0625f);
  safety_tick(true);
  CHECK(!running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_OVERTEMP\"") != NULL);
  CHECK(strcmp(send("RUN"), "ERR OUTPUT_DISCHARGING\r\n") == 0);
  CHECK(!active && !gpio_state[PD_BRIDGE_EN_PIN]);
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
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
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
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"FAN_FAULT\"") != NULL);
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
  hot_sample(35 * 16);
  cold_sample(cold);
  for (unsigned tick = 0; tick < 100; ++tick) safety_tick(true);
}

static float plant_second(float cold, float ambient) {
  thermal_second(cold);
  float demand = (float)applied_current();
  if (gpio_state[PD_TEC_DIR_PIN]) demand = -demand;
  return cold + (ambient - cold - 0.008f * demand) / 60.0f;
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
  CHECK(strstr(send("STATUS"), "\"drive_floor_pct\":") != NULL);
  CHECK(strcmp(send("SAVE"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("SET 12000 5500"), "ERR STOP_FIRST\r\n") == 0);

  /* Hold COLD far above target to saturate the PI. */
  thermal_second(42);
  thermal_second(42);
  CHECK(running && active);
  unsigned previous = applied_current();
  for (unsigned second = 0; second < 300; ++second) {
    thermal_second(45);
    unsigned ma = applied_current();
    CHECK(ma >= 500 && ma <= 4800);
    CHECK(100ull * applied_voltage() * ma <= 100ull * input_budget());
    CHECK(ma <= previous + 500);
    previous = ma;
  }
  CHECK(previous == 4800 && live_writes[2] > 0);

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
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
  cold_sample(25);
  run_cool();
  CHECK(applied_current() == 0);
  now_ms += 2001;
  hot_sample(35 * 16);
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);

  cold_sample(25);
  run_cool();
  cold_sensor.valid = false;
  cold_sensor.status = PD_TEMP_CRC;
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"COLD_SENSOR\"") != NULL);

  cold_sample(25);
  run_cool();
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  cold_sensor.valid = false;
  check_output();
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void thermal_live_readback(void) {
  if (!select_temperature("TARGET 10")) return;
  spin_up();
  cold_sample(30);
  run_cool();
  corrupt_live_current_readback = true;
  for (unsigned second = 0; second < 20; ++second) thermal_second(30);
  CHECK(live_writes[2] > 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN]);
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
  CHECK(record.version == 7);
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
  CHECK(active);
  CHECK(strcmp(send("MODE FIXED"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("GAINS 300 10"), "ERR STOP_FIRST\r\n") == 0);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(!active && !gpio_state[PD_PERMISSION_PIN]);

  CHECK(strcmp(send("SET 15000 4800"), "OK SET\r\n") == 0);
  run_cool();
  for (unsigned second = 0; second < 60; ++second) thermal_second(45);
  CHECK(output_settings.voltage_mv == 15000 && output_settings.current_ma == 4800);
  CHECK(programmed_ref == pd_reference_code(15000) && applied_current() > 2000);
  CHECK(strcmp(send("TARGET 50"), "OK TARGET\r\n") == 0);
  for (unsigned second = 0; second < 60; ++second) thermal_second(45);
  CHECK(active && running && gpio_state[PD_TEC_DIR_PIN] && applied_current() > 0);
}

/* Model startup with the previous profile still in flash. */
static void power_on_reset(void) {
  kill();
  now_ms = 0;
  power = (pd_power){0};
  fault = FAULT_NONE;
  session = (pd_session){0};
  pd_qualified = input_fault_seen = false;
  tach_pulses = tach_raw_edges = tach_fall_us = tach_rise_us = tach_gaps = 0;
  tach_has_fall = tach_has_rise = tach_valid_fall = false;
  configure_fan();
  output_checked_at = output_changed_at = permission_changed_at = output_bad_ms = output_last_bad_at = 0;
}

static void warm_restart(void) {
  begin_trace(40, 25);
  trace_second(40, 25);
  CHECK(running);
  safety_seconds(35, 38, 19, true);
  CHECK(running);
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
    /* A large heatsink may change little during the first powered window. */
    trace_second(25 + (float)(second > 24 ? second - 24 : 0) / 3,
                 42 - (float)(second < 28 ? second : 28) / 4);
  }
  CHECK(active && running);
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

static void reattach_after_active_pd_loss(void) {
  run_cool();
  adc_values[2] = 0;
  safety_seconds(2, 35, 25, false);
  CHECK(!active);
  adc_values[2] = 3174;
  safety_seconds(5, 35, 25, true);
  CHECK(!active);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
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
  fault = FAULT_COLD_OVERTEMP;
  const char *response = send("STATUS");
  CHECK(strstr(response, ",\"cold_age_ms\":4294967295,\"cold_status\":\"CONVERSION\",") != NULL);
  CHECK(strstr(response, "\"target_c\":-55.00") != NULL);
  CHECK(strlen(response) < CFG_TUD_CDC_TX_BUFSIZE);
  CHECK(strstr(response, "\"status_version\":2") != NULL && strstr(response, "\"drive_floor_pct\":100") != NULL);
  CHECK(strchr(response, '\r') == response + strlen(response) - 2);
  char tiny[5];
  CHECK(!status_checks(tiny, sizeof tiny));
  CHECK(!status_overrides(tiny, sizeof tiny));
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
  wait_for_discharge();
  adc_values[0] = adc_values[1] = 0;
  spin_up();
  hot_sample((int16_t)(hot * 16.0f + 0.5f));
  cold_sample(cold);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}
static void expect_trip(const char *reason) {
  CHECK(!active && !running && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(!gpio_state[PD_PERMISSION_PIN] || converter_registers[6] == TPS_MODE_OFF);
  CHECK(strcmp(fault_names[fault], reason) == 0);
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
static void input_budget_tracks_pd_voltage(void) {
  charger_fixture(20, 13, 7);
  adc_values[2] = 3333; /* About 21 V. Budget still uses at most the contract voltage. */
  begin_trace(25, 25);
  for (unsigned s = 1; s <= 12; ++s) trace_second(25 + 0.18f * s, 25 - 0.2f * s);
  unsigned nominal = applied_current();
  CHECK(nominal == 4750);
  adc_values[2] = 2880; /* About 18.14 V. */
  trace_second(27, 23);
  unsigned ma = applied_current();
  CHECK(running && ma > 500 && ma < nominal);
  CHECK(100ull * applied_voltage() * ma <= 100ull * input_budget());
}
static void input_budget_uses_loaded_voltage(void) {
  CHECK(strcmp(send("SET 15000 4800"), "OK SET\r\n") == 0);
  charger_fixture(20, 10, 7);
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
  CHECK(active && applied_current() == 4450);
  CHECK(applied_voltage() >= 8900 && applied_voltage() < 15000);
  CHECK(100ull * applied_voltage() * applied_current() <= 100ull * input_budget());
}
static void accepts_independent_ceilings(void) {
  CHECK(strcmp(send("SET 15000 6000"), "OK SET\r\n") == 0);
}
static void live_drive_writes_stay_within_budget(void) {
  charger_fixture(20, 12, 7);
  CHECK(strcmp(send("SET 15000 6000"), "OK SET\r\n") == 0);
  begin_trace(25, 25);
  trace_second(25, 25);
  const pd_drive high_voltage = {14100, 6000}, high_current = {8200, 6000};
  unsigned safe_high_voltage_ma = pd_input_current_limit(&settings, input_budget(), high_voltage.mv);
  CHECK(apply_drive(high_voltage, now_ms));
  measured_mv = 14050;
  measured_ma = 4300;
  now_ms += READBACK_SETTLE_MS;
  CHECK(apply_drive(high_voltage, now_ms) && applied_current() == safe_high_voltage_ma);

  /* Lower REF across an MSB boundary with a larger LSB, holding ILIM
   * until the output drops. The stub observes every live byte write. */
  CHECK(apply_drive(high_current, now_ms) && applied_current() == safe_high_voltage_ma);
  now_ms += READBACK_SETTLE_MS;
  CHECK(apply_drive(high_current, now_ms) && applied_current() == safe_high_voltage_ma);
  measured_mv = 8150;
  CHECK(apply_drive(high_current, now_ms) && applied_current() == 6000);
  CHECK(apply_drive(high_voltage, now_ms) && applied_current() == safe_high_voltage_ma);
  CHECK(peak_live_ref_product * 100ull <= 75200ull * input_budget());
}
/* Input power = TEC budget / 85% converter efficiency + fan/logic reserve.
 * It must fit the charger's offer and stay below the eFuse's 5420 mA
 * minimum current limit (TPS26630, 3.09 kOhm ILIM). */
static void budget_fits_charger_and_efuse(void) {
  const pd_offer offers[] = {{20000, 2250}, {20000, 3000}, {20000, 5000}, {9000, 3000}, {15000, 3000}};
  for (unsigned i = 0; i < count_of(offers); ++i) {
    uint64_t input_uw = (uint64_t)pd_tec_budget_uw(&settings, offers[i]) * 100u / 85u +
                        settings.runtime.reserve_mw * 1000u;
    CHECK(input_uw <= (uint64_t)offers[i].mv * offers[i].ma);
    CHECK(input_uw / offers[i].mv < 5420u);
  }
}
static void nominal_100w_contract_allows_72w(void) {
  CHECK(pd_tec_budget_uw(&settings, (pd_offer){20000, 5000}) == 72250000u);
}
static void continuous_low_drive(void) {
  if (!select_temperature("TARGET 20")) return;
  CHECK(strcmp(send("SET 2100 500"), "OK SET\r\n") == 0);
  cold_sample(21);
  run_cool();
  for (unsigned i = 0; i < 20; ++i) thermal_second(20.875f);
  CHECK(running && applied_current() == 500);
  unsigned higher_mv = applied_voltage();
  thermal_second(20.375f);
  thermal_second(20.375f);
  unsigned lower_mv = applied_voltage();
  CHECK(running && applied_current() == 500 && lower_mv >= 800 && lower_mv < higher_mv);
  for (unsigned i = 0; i < 24; ++i) {
    now_ms += 1000;
    hot_sample(37 * 16);
    cold_sample(20.375f);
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
  power_on_reset();
  adc_values[0] = adc_values[1] = 0;
  safety_seconds(6, 30, 25, true);
  CHECK(!active && !gpio_get(PD_PERMISSION_PIN));
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  trace_second(31, 24);
  power_on_reset();
  safety_seconds(6, 30, 25, true);
  CHECK(!active && !gpio_get(PD_PERMISSION_PIN));
}
static void tach_window_after_flash_erase(void) {
  adc_values[0] = adc_values[1] = 0;
  spin_up();
  while (now_ms - fan.sampled_at < 150) safety_tick(true);
  flash_erase_ms = 380;
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  CHECK(flash_erases == 1);
  trace_second(26, 24);
  CHECK(fan_ready());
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

static void efuse_fault_while_qualified(void) {
  adc_values[2] = 0;
  gpio_put(TEST_EFUSE_FLT_PIN, false);
  safety_seconds(2, 30, 25, false);
  CHECK(fault == FAULT_NONE);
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

static void fault_clears_oe_on_i2c(void) {
  begin_trace(30, 25);
  trace_second(30, 25);
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  expect_trip("OVERTEMP");
  CHECK(converter_registers[6] == TPS_MODE_OFF);

  begin_trace(30, 25);
  trace_second(30, 25);
  unsigned writes = mode_off_writes;
  i2c_ok = false;
  hot_sample((PD_HOT_DEFAULT_CC * 16 / 100) + 1);
  safety_tick(true);
  expect_trip("OVERTEMP");
  CHECK(mode_off_writes == writes + 1);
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
  CHECK(strcmp(send("LIMITS COLD 40"), "OK LIMITS\r\n") == 0);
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
  CHECK(!active);
  safety_seconds(4, 35, 25, false);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(1, 35, 25, false);
  CHECK(running);
  CHECK(strcmp(send("UNLOCK LIMITS"), "ERR STOP_FIRST\r\n") == 0);
  now_ms += 2001;
  check_output();
  expect_trip("HOT_SENSOR");
}

static void runtime_cold_limits(void) {
  CHECK(strcmp(send("LIMITS TEMP 10 35"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS COLD 40"), "OK LIMITS\r\n") == 0);
  begin_trace(35, 39);
  trace_second(36, 40.0625f);
  expect_trip("COLD_OVERTEMP");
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
  CHECK(strcmp(send("LIMITS CHECK PROBES OFF"), "OK LIMITS\r\n") == 0);
  spin_up();
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0); /* Both probes are missing. */
  safety_seconds(3, 60, 55, true);
  safety_seconds(3, 60, 5, true);
  CHECK(running && fault == FAULT_NONE);
}

static void override_budget_parameters(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS BUDGET 4 2000"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("SET 15965 6350"), "OK SET\r\n") == 0);
  run_cool();
  CHECK(running && applied_current() == 5000 && programmed_ref == 2047);
  CHECK(strstr(send("STATUS"), "\"overrides\":[\"set\",\"budget\"]") != NULL);
  safety_seconds(3, 35, 25, true);
  CHECK(running);
}

static void override_probe_age_keeps_temp_feedback(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK PROBES OFF"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS PROBES 5000 3"), "OK LIMITS\r\n") == 0);
  CHECK(strcmp(send("MODE TEMP"), "OK MODE\r\n") == 0);
  spin_up();
  CHECK(strcmp(send("RUN"), "ERR RUN_CHECK_STATUS\r\n") == 0);
  CHECK(fault == FAULT_COLD_SENSOR);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  for (unsigned tick = 0; tick < 250; ++tick) safety_tick(true);
  CHECK(active && fault == FAULT_NONE);
  for (unsigned tick = 0; tick <= 250; ++tick) safety_tick(true);
  expect_trip("COLD_SENSOR");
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
  CHECK(pd_user_start() && active);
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
  CHECK(!active && !gpio_state[PD_BRIDGE_EN_PIN]);
  watchdog_core_mask = 0;
  supervisor_without_core0(1);
  CHECK(adc_core_mask == (1u << 1) && watchdog_core_mask == (1u << 1));
  CHECK(strstr(send("STATUS"), "\"fault\":\"CORE0_STALL\"") != NULL);
  flash_lockout_available = true;
}

static void core0_stall_disarms_idle_temp(void) {
  spin_up();
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(pd_user_temp_mode(true) && pd_user_target(2500) && pd_user_start());
  CHECK(active && !running && !gpio_state[PD_PERMISSION_PIN]);
  core0_alive();
  supervisor_without_core0(CORE0_STALL_MS / 10);
  CHECK(!active && fault == FAULT_CORE0_STALL);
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
  CHECK(!active && !gpio_state[PD_BRIDGE_EN_PIN] && fault == FAULT_OVERTEMP);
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
    {20, 7, 7, "PD: 45 W charger (20.0 V 2.25 A), TEC limited to 31.1 W"},
    {20, 10, 7, "PD: 60 W charger (20.0 V 3.00 A), TEC limited to 42.3 W"},
    {20, 15, 7, "PD: 100 W charger (20.0 V 5.00 A), TEC limited to 72.3 W"},
    {9, 10, 3, "PD: 27 W charger (9.0 V 3.00 A), TEC limited to 17.6 W"},
    {15, 10, 5, "PD: 45 W charger (15.0 V 3.00 A), TEC limited to 31.1 W"},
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
  spin_up();
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(5, 35, 25, true);
  CHECK(running && applied_current() > 1500);
  CHECK(bridge_enable_edges == 1 && gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
}

static void development_temp_heats(void) {
  charger_fixture(20, 15, 7);
  spin_up();
  CHECK(select_temperature("TARGET 30"));
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(3, 35, 25, true);
  CHECK(gpio_state[PD_TEC_DIR_PIN] && gpio_state[PD_BRIDGE_EN_PIN] && applied_current() > 0);
  CHECK(thermal.demand_ma < 0 && strstr(send("STATUS"), "\"demand_ma\":-") != NULL);
}

static void development_direction_waits_for_zero(void) {
  charger_fixture(20, 15, 7);
  spin_up();
  CHECK(select_temperature("TARGET 20"));
  hot_sample(35 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(3, 35, 25, true);
  unsigned cooling_ma = applied_current();
  CHECK(!gpio_state[PD_TEC_DIR_PIN] && cooling_ma >= 500);
  CHECK(strcmp(send("TARGET 35"), "OK TARGET\r\n") == 0);
  hot_sample(35 * 16);
  cold_sample(25);
  for (unsigned tick = 0; tick < 50; ++tick) safety_tick(true);
  CHECK(applied_current() > 0 && applied_current() < cooling_ma);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
  for (unsigned tick = 0; tick < 300 && running; ++tick) {
    if (tick % 100 == 0) {
      hot_sample(35 * 16);
      cold_sample(25);
    }
    safety_tick(true);
  }
  CHECK(!running && gpio_state[PD_PERMISSION_PIN] && gpio_state[PD_BRIDGE_EN_PIN]);

  manual_output = true;
  adc_values[0] = 0;
  adc_values[1] = 100;
  for (unsigned tick = 0; tick < 10; ++tick) safety_tick(true);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
  adc_values[1] = 200; /* An excursion above 900 mV restarts the timer. */
  safety_tick(true);
  adc_values[1] = 100;
  for (unsigned tick = 0; tick < 10; ++tick) safety_tick(true);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);

  safety_tick(true);
  CHECK(!gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
  manual_output = false;
  safety_seconds(1, 35, 25, true);
  CHECK(running && gpio_state[PD_BRIDGE_EN_PIN] && applied_current() >= 50 && applied_current() <= 500);
  CHECK(!unsafe_direction_change);
  CHECK(direction_changed_at - bridge_disabled_at >= BRIDGE_GATE_SETTLE_MS);
  CHECK(bridge_enabled_at - direction_changed_at >= BRIDGE_GATE_SETTLE_MS);
}

static void development_fixed_polarity_and_cutoffs(void) {
  CHECK(strcmp(send("POLARITY HEAT"), "OK POLARITY\r\n") == 0);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  power_on_reset();
  CHECK(pd_profile_read(FLASH_VIEW(PROFILE_OFFSET), &settings));
  CHECK(settings.polarity == PD_POLARITY_HEAT);
  CHECK(!gpio_state[PD_TEC_DIR_PIN] && !gpio_state[PD_BRIDGE_EN_PIN]);
  safety_seconds(4, 30, 8, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(3, 35, 8, true);
  CHECK(running && gpio_state[PD_TEC_DIR_PIN] && !unsafe_direction_change);
  CHECK(strcmp(send("POLARITY COOL"), "OK POLARITY\r\n") == 0);
  safety_seconds(4, 35, 8, true);
  CHECK(running && !gpio_state[PD_TEC_DIR_PIN] && !unsafe_direction_change);
  CHECK(strcmp(send("POLARITY HEAT"), "OK POLARITY\r\n") == 0);
  safety_seconds(6, 35, 8, true);
  CHECK(running && gpio_state[PD_TEC_DIR_PIN] && !unsafe_direction_change);
  trace_second(56, 30);
  expect_trip("OVERTEMP");
  CHECK(!gpio_state[PD_BRIDGE_EN_PIN]);
  run_cool();
  CHECK(running && gpio_state[PD_TEC_DIR_PIN]);
  trace_second(35, 51);
  expect_trip("COLD_OVERTEMP");
  CHECK(!gpio_state[PD_BRIDGE_EN_PIN]);
}

static void development_fan_voltage(void) {
  charger_fixture(9, 10, 3);
  safety_seconds(4, 30, 25, true);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && !gpio_state[PD_PERMISSION_PIN]);
  CHECK(strstr(send("STATUS"), "fan needs ≥15 V charger") != NULL);

  /* Keep tach supervision and independently allow this input voltage. */
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CHECK FAN-VOLTAGE OFF"), "OK LIMITS\r\n") == 0);
  safety_seconds(4, 30, 25, false);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && !active);
  CHECK(fault == FAULT_FAN_VOLTAGE); /* Keep the first failed qualification. */
  safety_seconds(4, 30, 25, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(4, 30, 25, true);
  CHECK(running && applied_current() > 0);
}

static void development_waits_for_contract(void) {
  charger_fixture(20, 7, 7);
  pd_registers[0] = 0x63; /* 20 V / 1.25 A startup. */
  pd_auto_contract = false;
  safety_seconds(4, 30, 25, true);
  CHECK(pd_requests > 0 && pd_registers[8] == 0xA0 && pd_registers[9] == 1);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && !gpio_state[PD_PERMISSION_PIN]);

  pd_registers[0] = 0x67;
  safety_seconds(4, 30, 25, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(1, 30, 25, true);
  CHECK(running);
  pd_i2c_ok = false;
  safety_tick(true);
  CHECK(!active && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(!gpio_state[PD_PERMISSION_PIN] || converter_registers[6] == TPS_MODE_OFF);
}

static void development_current_ramp_and_leds(void) {
  spin_up();
  hot_sample(30 * 16);
  cold_sample(25);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  CHECK(!running && !gpio_state[PD_RUN_LED_PIN]);
  safety_seconds(1, 30, 25, true);
  CHECK(running && applied_current() >= 450 && applied_current() <= 500);
  bool saw_on = false, saw_off = false;
  for (unsigned tick = 0; tick < 100; ++tick) {
    safety_tick(true);
    saw_on |= gpio_state[PD_RUN_LED_PIN];
    saw_off |= !gpio_state[PD_RUN_LED_PIN];
  }
  CHECK(saw_on && saw_off);
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS BUDGET 5 1000"), "OK LIMITS\r\n") == 0);
  safety_seconds(1, 30, 25, true);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
  safety_seconds(1, 30, 25, true);
  hot_sample(30 * 16);
  cold_sample(25);
  for (unsigned tick = 0; tick < 100; ++tick) {
    safety_tick(true);
    CHECK(gpio_state[PD_RUN_LED_PIN]);
  }
  charger_fixture(15, 0, 5); /* 7.5 W contract leaves <5 W at default settings. */
  safety_seconds(1, 30, 25, true);
  CHECK(!running);
  CHECK(strcmp(send("LIMITS BUDGET 12 3000"), "OK LIMITS\r\n") == 0);
  saw_on = saw_off = false;
  for (unsigned tick = 0; tick < 100; ++tick) {
    safety_tick(true);
    saw_on |= gpio_state[PD_FAULT_LED_PIN];
    saw_off |= !gpio_state[PD_FAULT_LED_PIN];
  }
  CHECK(saw_on && !saw_off);
  CHECK(strncmp(send("RUN"), "ERR", 3) == 0 && fault == FAULT_CHARGER_WEAK);
  CHECK(strstr(send("STATUS"), "charger too weak") != NULL);
}

static void reversal_with_charge_after_shunt(void) {
  run_cool();
  CHECK(strcmp(send("POLARITY HEAT"), "OK POLARITY\r\n") == 0);
  for (unsigned i = 0; i < 1500 && running; ++i) {
    if (i % 100 == 0) {
      hot_sample(35 * 16);
      cold_sample(25);
    }
    safety_tick(true);
  }
  CHECK(!running && gpio_state[PD_BRIDGE_EN_PIN]);
  manual_output = true;
  adc_values[0] = 0; /* No shunt current while the bridge-side capacitor is charged. */
  adc_values[1] = 280; /* About 1.96 V on DRIVER_OUT. */
  for (unsigned i = 0; i < 20; ++i) safety_tick(true);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
  CHECK(gpio_state[PD_PERMISSION_PIN] && converter_registers[6] == TPS_MODE_OFF);
  adc_values[1] = 100; /* About 0.70 V, below the discharge threshold. */
  for (unsigned i = 0; i < 9; ++i) safety_tick(true);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
  manual_output = false;
  safety_seconds(1, 35, 25, true);
  CHECK(running && gpio_state[PD_TEC_DIR_PIN]);
  CHECK(!unsafe_direction_change && direction_changed_at - bridge_disabled_at >= BRIDGE_GATE_SETTLE_MS);
}

static void stop_discharges_converter_output(void) {
  run_cool();
  manual_output = true;
  CHECK(strcmp(send("STOP"), "OK STOP\r\n") == 0);
  CHECK(!active && !running && gpio_state[PD_BRIDGE_EN_PIN] && gpio_state[PD_PERMISSION_PIN]);
  CHECK(converter_registers[6] == TPS_MODE_OFF);
  for (unsigned i = 0; i < 20; ++i) safety_tick(true);
  CHECK(gpio_state[PD_BRIDGE_EN_PIN] && gpio_state[PD_PERMISSION_PIN]);
  adc_values[0] = adc_values[1] = 0;
  for (unsigned i = 0; i < 20; ++i) safety_tick(true);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !gpio_state[PD_BRIDGE_EN_PIN] && fault == FAULT_STOP);
}

static void discharge_does_not_hide_first_fault(void) {
  run_cool();
  manual_output = true;
  while (now_ms % 1000u < 500u) safety_tick(true);
  gpio_state[TEST_EFUSE_FLT_PIN] = false;
  adc_values[2] = 0;
  pd_registers[0] = pd_registers[1] = 0;
  safety_tick(true);
  CHECK(fault == FAULT_INPUT_EFUSE && !gpio_state[PD_BRIDGE_EN_PIN]);
  CHECK(gpio_state[PD_FAULT_LED_PIN]);
  for (unsigned i = 0; i < 150; ++i) safety_tick(true);
  CHECK(fault == FAULT_INPUT_EFUSE && gpio_state[PD_FAULT_LED_PIN]);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !gpio_state[PD_TEC_DIR_PIN]);
}

static void unlocked_high_resistance_uses_full_width(void) {
  CHECK(strcmp(send("UNLOCK LIMITS"), "OK UNLOCK LIMITS\r\n") == 0);
  CHECK(strcmp(send("LIMITS CONTROL 500 50"), "OK LIMITS\r\n") == 0);
  run_cool();
  manual_output = true;
  adc_values[0] = 13; /* Approximately 52 mA. */
  adc_values[1] = 1600; /* Approximately 11.2 V. */
  safety_tick(true);
  unsigned expected = (uint32_t)measured_mv * 1000u / measured_ma + 10u;
  CHECK(expected > UINT16_MAX && load_mohm == expected);
}

static void interrupted_save_preserves_profile(void) {
  CHECK(strcmp(send("SET 12000 3000"), "OK SET\r\n") == 0);
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  CHECK(strcmp(send("SET 13000 4000"), "OK SET\r\n") == 0);
  flash_program_bytes = 8; /* Power failed after erase and before a complete page. */
  CHECK(strcmp(send("SAVE"), "ERR SAVE\r\n") == 0);
  power_on_reset();
  CHECK(saved_valid && load_saved_profile());
  CHECK(saved_settings.voltage_mv == 12000 && saved_settings.current_ma == 3000);
  CHECK(!active && !running);

  flash_program_bytes = FLASH_PAGE_SIZE;
  CHECK(strcmp(send("SAVE"), "OK SAVE\r\n") == 0);
  CHECK(load_saved_profile());
  CHECK(saved_settings.voltage_mv == 13000 && saved_settings.current_ma == 4000);

  CHECK(strcmp(send("SET 14000 4500"), "OK SET\r\n") == 0);
  flash_program_bytes = sizeof(pd_profile) + sizeof(uint32_t); /* Torn generation metadata. */
  CHECK(strcmp(send("SAVE"), "ERR SAVE\r\n") == 0);
  CHECK(load_saved_profile());
  CHECK(saved_settings.voltage_mv == 13000 && saved_settings.current_ma == 4000);
}

typedef struct { const char *name; void (*check)(void); } scenario;

int main(void) {
  const scenario tests[] = {
    {"charger offers determine the TEC power budget", development_pd_budget},
    {"5 V-only and legacy sources report a weak charger and keep TEC off", development_weak_charger},
    {"fan voltage rule is independent of tach qualification", development_fan_voltage},
    {"startup contract cannot energize the TEC before the request succeeds", development_waits_for_contract},
    {"current ramps and LEDs show the available TEC budget", development_current_ramp_and_leds},
    {"FIXED polarity saves, switches under load, and respects both cutoffs", development_fixed_polarity_and_cutoffs},
    {"RUN starts with healthy power, fan and probes", development_run_without_interlock},
    {"STOP reports converter write failure", stop_bus_failure},
    {"fresh probes do not start a saved profile", idle_with_fresh_probes},
    {"RUN requires a fresh HOT sample", run_requires_fresh_hot_sample},
    {"overtemperature turns output off", overtemperature},
    {"an overheated HOT probe blocks RUN", hot_start},
    {"invalid or stale HOT sample turns off", invalid_or_stale_hot_sample},
    {"brief current noise leaves output running", adc_noise},
    {"sustained excess trips both ADC windows", sustained_adc_excess},
    {"temperature PID converges after saturation and respects slew and power ceilings", thermal_control},
    {"temperature mode stops on invalid and stale COLD readings", thermal_cold_fault},
    {"live current readback mismatch reports a BUS fault", thermal_live_readback},
    {"v1 profile loads in FIXED and saves as v7", legacy_profile_loads_fixed},
    {"TEMP RUN applies live ceilings after loading a saved profile", saved_temperature_profile},
    {"STATUS sends a complete JSON line with long probe ages", status_fits},
    {"COLD overtemperature turns output off in FIXED", cold_overtemperature},
    {"FIXED requires a valid COLD probe at startup and in operation", fixed_requires_cold_probe},
    {"explicit RUN requires fan tach", fan_required_at_start},
    {"fan stall during operation turns output off", stalled_fan},
    {"TARGET reports clamping to the 10 C floor", minimum_target},
    {"warm restart tolerates modest HOT cooldown", warm_restart},
    {"TEMP cools a warm load even while COLD is warmer than HOT", warm_load},
    {"tach chatter cannot satisfy fan supervision", tach_noise},
    {"PD returns while the MCU remains powered without rearming output", reattach_after_active_pd_loss},
    {"a 600 RPM fan qualifies", quiet_fan},
    {"intermittent converter shutdown is detected", converter_shutdown_cycles},
    {"collapsed voltage and current trip during RUN", collapsed_output},
    {"energized output while OFF blocks RUN", output_present_while_off},
    {"OFF accepts passive TEC voltage and detects excess", passive_tec_voltage_in_off},
    {"stuck-high converter EN blocks RUN", stuck_en_off_command},
    {"missing converter EN during RUN shuts down", missing_en_during_run},
    {"input voltage droop derates the applied current limit", input_budget_tracks_pd_voltage},
    {"valid loaded voltage allows a lower REF and higher ILIM within budget", input_budget_uses_loaded_voltage},
    {"SET accepts independent 15 V and 6 A ceilings", accepts_independent_ceilings},
    {"each live REF and ILIM write stays within the power budget", live_drive_writes_stay_within_budget},
    {"100 W contract leaves 72.3 W after losses", nominal_100w_contract_allows_72w},
    {"TEC budget covers converter losses and the input eFuse", budget_fits_charger_and_efuse},
    {"positive sub-floor demand tapers REF with output continuously enabled", continuous_low_drive},
    {"blank profile defaults to 36 W and 55 C HOT", derated_defaults},
    {"Claude R1 saved profile requires RUN at every boot", saved_profile_always_requires_run},
    {"flash erase does not poison the tach window", tach_window_after_flash_erase},
    {"600 RPM accepts one edge of quantization", fan_minimum_with_edge_quantization},
    {"20 Hz narrow injected tach cannot qualify", narrow_injected_fan_tach},
    {"tach pulses bunched into bursts cannot qualify", burst_injected_fan_tach},
    {"eFuse fault shuts down from qualified PD even when the rail drops", efuse_fault_while_qualified},
    {"P6 thermal fault attempts to clear OE over I2C", fault_clears_oe_on_i2c},
    {"STATUS exposes unlocked limits and TARGET clamps at both signed bounds", status_and_target_limits},
    {"USB temperature limits apply to target clamping and output shutdown", runtime_temperature_limits},
    {"Fan supervision can be disabled explicitly", runtime_fan_requirement},
    {"COLD cutoff uses the selected limit", runtime_cold_limits},
    {"A new REQUIRED tach window invalidates the old qualification", runtime_fan_window},
    {"ANY accepts out-of-window tach and trips when pulses stop", runtime_fan_any_still_needs_tach},
    {"unlocked SET reaches the TPS55289 register bounds and saves", override_electrical_settings},
    {"delivery, converter fault, and off-state voltage checks can be disabled", override_output_checks},
    {"FIXED can run without probes or software thermal cutoffs", override_thermal_checks},
    {"a custom budget applies at DAC full scale at the selected limits", override_budget_parameters},
    {"a custom freshness threshold keeps the COLD feedback requirement in TEMP", override_probe_age_keeps_temp_feedback},
    {"USB is serviced on core0 while ADC and watchdog run on core1", usb_and_safety_have_separate_cores},
    {"user requests use the same mailbox validation as USB", user_requests_share_usb_validation},
    {"core0 stall deasserts permission while core1 keeps polling and feeding the watchdog", core0_stall_keeps_supervisor_running},
    {"core0 stall disarms TEMP even at zero demand", core0_stall_disarms_idle_temp},
    {"heartbeat override persists and core1 still enforces the other checks", heartbeat_override_persists_and_keeps_other_checks},
    {"TEMP heats below its target", development_temp_heats},
    {"TEMP reversal restarts its low-voltage window after a voltage excursion", development_direction_waits_for_zero},
    {"reversal waits for bridge-side charge with zero shunt current", reversal_with_charge_after_shunt},
    {"STOP discharges the rail before disabling the bridge", stop_discharges_converter_output},
    {"a latched input fault keeps its code and LED through shutdown", discharge_does_not_hide_first_fault},
    {"low current does not truncate the load resistance", unlocked_high_resistance_uses_full_width},
    {"an interrupted save preserves the last complete profile", interrupted_save_preserves_profile},
  };
  unsigned failed = 0;
  for (unsigned i = 0; i < count_of(tests); ++i) {
    scenario test = tests[i];
    reset_fixture();
    passed = true;
    test.check();
    printf("%s %s", passed ? "PASS" : "FAIL", test.name);
    if (!passed) printf(" (fault %s)", fault_names[fault]);
    putchar('\n');
    failed += !passed;
  }
  printf("%zu scenarios, %u failed\n", count_of(tests), failed);
  return failed != 0;
}
