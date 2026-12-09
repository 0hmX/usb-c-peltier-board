#include <stdio.h>
#include <string.h>
#include "pico_sdk_stub.h"

/* Exercise the application paths, including the actual STATUS and STOP replies. */
#define main firmware_main
#include "../src/main.c"
#undef main

void pd_onewire_init(unsigned pin) { (void)pin; }
const pd_temp_bus pd_onewire_bus = {0};
void pd_usb_identity_init(void) {}

static bool passed;
#define CHECK(condition) do { \
  if (!(condition)) { printf("  line %d: %s\n", __LINE__, #condition); passed = false; } \
} while (0)

static const char *send(const char *line) {
  cdc_reply[0] = '\0';
  command(line);
  return cdc_reply;
}

static void reset_fixture(void) {
  now_ms = 100;
  memset(watchdog_regs.scratch, 0, sizeof watchdog_regs.scratch);
  memset(gpio_state, 0, sizeof gpio_state);
  gpio_state[PD_DRIVER_FAULT_PIN] = true;
  memset(converter_registers, 0, sizeof converter_registers);
  i2c_ok = true;
  adc_values[0] = 1489; /* About 6.0 A. */
  adc_values[1] = 2482; /* About 12 V. */
  adc_values[2] = 3174; /* About 20 V. */
  saved_settings = settings = (pd_settings){12000, 6000};
  saved_valid = true;
  pd_session_init(&session, saved_valid, false);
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

static void run_cool(void) {
  hot_sample(35 * 16);
  CHECK(strcmp(send("RUN"), "OK RUN\r\n") == 0);
}

static void stop_bus_failure(void) {
  run_cool();
  i2c_ok = false;
  CHECK(strcmp(send("STOP"), "ERR STOP_BUS\r\n") == 0);
  CHECK(!gpio_state[PD_PERMISSION_PIN] && !running && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"BUS\"") != NULL);
}

static void auto_requires_hot_sample(void) {
  check_saved_profile(now_ms);
  now_ms += 1000;
  check_saved_profile(now_ms);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN]);
  hot_sample(35 * 16);
  check_saved_profile(now_ms);
  CHECK(running);
}

static void run_requires_fresh_hot_sample(void) {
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
  hot_sample(PD_HOT_LIMIT_SIXTEENTHS_C);
  check_output();
  CHECK(running);
  hot_sample(PD_HOT_LIMIT_SIXTEENTHS_C + 1);
  check_output();
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void hot_start(void) {
  hot_sample(PD_HOT_LIMIT_SIXTEENTHS_C + 1);
  check_saved_profile(now_ms);
  now_ms += 1000;
  check_saved_profile(now_ms);
  CHECK(!running && !gpio_state[PD_PERMISSION_PIN] && session.safety_latched);
  CHECK(strstr(send("STATUS"), "\"fault\":\"OVERTEMP\"") != NULL);
}

static void hot_sample_timeout(void) {
  run_cool();
  hot_sensor.valid = false;
  hot_sensor.status = PD_TEMP_CRC;
  now_ms = hot_sensor.sampled_at + PD_HOT_TIMEOUT_MS - 1;
  check_output();
  CHECK(running);
  ++now_ms;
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
  for (unsigned i = 0; i < 8; ++i) current_sample(1489); /* About 6000 mA. */
  for (unsigned i = 0; i < 3; ++i) current_sample(1651); /* About 6652 mA. */
  for (unsigned i = 0; i < 8; ++i) current_sample(1489);
  CHECK(running && !session.safety_latched);
}

static void sustained_adc_excess(void) {
  const uint16_t sustained_current = 1700; /* About 6850 mA. */
  run_cool();
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(sustained_current);
  CHECK(running);
  for (unsigned i = 0; i < LIMIT_WINDOW_SAMPLES; ++i) current_sample(1489);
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
  CHECK(strcmp(send("CLEAR"), "OK CLEAR\r\n") == 0);
  CHECK(restore_fault(false) == FAULT_NONE);
  CHECK(restore_fault(true) == FAULT_RESET);
  watchdog_regs.scratch[FAULT_SCRATCH_INDEX] = 0x53414645u;
  CHECK(restore_fault(false) == FAULT_RESET);
}

int main(void) {
  const struct { const char *name; void (*check)(void); } tests[] = {
    {"STOP reports converter write failure", stop_bus_failure},
    {"saved profile waits for a HOT sample", auto_requires_hot_sample},
    {"RUN requires a fresh HOT sample", run_requires_fresh_hot_sample},
    {"overtemperature latches output off", overtemperature},
    {"an overheated HOT probe blocks automatic start", hot_start},
    {"invalid HOT sample times out", hot_sample_timeout},
    {"brief current noise leaves output running", adc_noise},
    {"sustained excess trips both ADC windows", sustained_adc_excess},
    {"watchdog reset retains the fault reason", retained_fault_reason},
  };
  unsigned failed = 0;
  for (unsigned i = 0; i < count_of(tests); ++i) {
    reset_fixture();
    passed = true;
    tests[i].check();
    printf("%s %s\n", passed ? "PASS" : "FAIL", tests[i].name);
    failed += !passed;
  }
  printf("%zu scenarios, %u failed\n", count_of(tests), failed);
  return failed != 0;
}
