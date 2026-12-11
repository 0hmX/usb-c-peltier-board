#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "policy.h"
#include "profile.h"
#include "session.h"

static void rejects_atomically(const void *record) {
  pd_settings settings;
  pd_defaults(&settings);
  pd_set(&settings, 2700, 500);
  pd_settings before = settings;
  assert(!pd_profile_read(record, &settings));
  assert(memcmp(&settings, &before, sizeof settings) == 0);
}

static void profile_tests(void) {
  pd_settings settings, restored;
  pd_defaults(&settings);
  assert(pd_set(&settings, 12000, 5500));
  settings.mode = PD_MODE_TEMP;
  settings.target_centi_c = -500;
  settings.limits_unlocked = true;
  settings.kp_ma_per_c = 375;
  settings.ki_ma_per_c_s = 7;
  settings.kd_ma_s_per_c = 130;
  settings.polarity = PD_POLARITY_HEAT;
  settings.limits = (pd_setup_limits){
    .hot_cutoff_cc = 6500, .cold_cutoff_cc = 6000,
    .temp_min_cc = -1000, .temp_max_cc = 5500,
    .fan_mode = PD_FAN_ANY, .fan_min_rpm = 700, .fan_max_rpm = 4700,
  };
  settings.runtime = (pd_runtime_limits){
    .checks = settings.runtime.checks & ~(PD_CHECK_BIT(PD_CHECK_BUDGET) | PD_CHECK_BIT(PD_CHECK_DELIVERY)),
    .margin_pct = 10, .reserve_mw = 6300, .pd_min_mv = 15000, .pd_max_mv = 23000,
    .pd_qualify_ms = 500, .slew_ma_per_s = 50, .temp_drive_floor_ma = 100,
    .probe_age_ms = 5000, .probe_failures = 4,
  };
  pd_profile record;
  pd_profile_make(&record, &settings);
  assert(sizeof record == 96 && record.version == 7);
  assert(pd_profile_read(&record, &restored));
  assert(pd_check_enabled(&restored, PD_CHECK_CORE0_STALL)); /* Default for new records. */
  assert(restored.voltage_mv == 12000 && restored.current_ma == 5500);
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == -500 && restored.limits_unlocked);
  assert(restored.kp_ma_per_c == 375 && restored.ki_ma_per_c_s == 7 && restored.kd_ma_s_per_c == 130);
  assert(restored.polarity == PD_POLARITY_HEAT);
  assert(memcmp(&restored.limits, &settings.limits, sizeof settings.limits) == 0);

  assert(memcmp(&restored.runtime, &settings.runtime, sizeof settings.runtime) == 0);

  const uint8_t v4[] = {
    0x31,0x50,0x44,0x50,0x04,0x00,0xE0,0x2E,0x7C,0x15,0x0B,0x00,0x0C,0xFE,0x77,0x01,
    0x07,0x00,0x00,0x00,0x64,0x19,0x18,0xFC,0x70,0x17,0x18,0xFC,0x7C,0x15,0x01,0x00,
    0xBC,0x02,0x5C,0x12,0xB8,0x0B,0x20,0x4E,0x08,0x00,0x0C,0x00,0x01,0x00,0x06,0x00,
    0x08,0x00,0x32,0x00,0x5A,0x00,0xA0,0x00,0x50,0x00,0x18,0x00,0x06,0x00,0x08,0x00,
    0x02,0x00,0x40,0x00,0x7A,0x24,0x25,0xF0,
  };
  pd_settings defaults;
  pd_defaults(&defaults);
  assert(pd_profile_read(v4, &restored));
  assert(restored.mode == PD_MODE_TEMP && restored.limits_unlocked && restored.target_centi_c == -500);
  assert(restored.polarity == PD_POLARITY_COOL && restored.kd_ma_s_per_c == PD_DEFAULT_KD);
  assert(memcmp(&restored.limits, &settings.limits, sizeof settings.limits) == 0);
  assert(memcmp(&restored.runtime, &defaults.runtime, sizeof defaults.runtime) == 0);

  const uint8_t v5[] = {
    0x31, 0x50, 0x44, 0x50, 0x05, 0x00, 0xE0, 0x2E, 0xB8, 0x0B, 0x01, 0x00, 0xD0, 0x07, 0x2C, 0x01,
    0x05, 0x00, 0x00, 0x00, 0x7C, 0x15, 0xE8, 0x03, 0x88, 0x13, 0xE8, 0x03, 0x88, 0x13, 0x00, 0x00,
    0x58, 0x02, 0x30, 0x11, 0xC4, 0x09, 0x98, 0x3A, 0x0C, 0x00, 0x10, 0x00, 0x02, 0x00, 0x08, 0x00,
    0x0A, 0x00, 0x2D, 0x00, 0x4B, 0x00, 0x80, 0x00, 0x40, 0x00, 0x20, 0x00, 0x08, 0x00, 0x0C, 0x00,
    0x04, 0x00, 0x30, 0x00, 0xFF, 0x7F, 0x04, 0x10, 0x70, 0x17, 0x55, 0x00, 0x50, 0x46, 0xF0, 0x55,
    0xE8, 0x03, 0xDC, 0x05, 0x64, 0x00, 0xF4, 0x01, 0xD0, 0x07, 0x02, 0x00, 0xE0, 0xC0, 0xFE, 0x0D,
  };
  assert(pd_profile_read(v5, &restored));
  assert(memcmp(&restored.runtime, &defaults.runtime, sizeof defaults.runtime) == 0);

  const uint8_t v2[] = {
    0x31,0x50,0x44,0x50,2,0,0xE0,0x2E,0x7C,0x15,3,0,0xF3,0xFD,0x77,1,7,0,0,0,0xFA,0xAE,0x6D,0x23,
  };
  assert(pd_profile_read(v2, &restored));
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == 1000 && !restored.limits_unlocked);
  assert(memcmp(&restored.limits, &defaults.limits, sizeof defaults.limits) == 0);
  const uint8_t v3_locked[] = {
    0x31,0x50,0x44,0x50,3,0,0xE0,0x2E,0x7C,0x15,3,0,0xE8,3,0x77,1,7,0,0,0,0x92,0x53,0x95,0x98,
  };
  assert(pd_profile_read(v3_locked, &restored) && !restored.limits_unlocked);
  assert(memcmp(&restored.limits, &defaults.limits, sizeof defaults.limits) == 0);
  const uint8_t v3[] = {
    0x31,0x50,0x44,0x50,3,0,0xE0,0x2E,0x7C,0x15,7,0,0xD4,0x30,0x77,1,7,0,0,0,0x15,0x0A,0x97,0xDA,
  };
  assert(pd_profile_read(v3, &restored));
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == 5000 && !restored.limits_unlocked);
  assert(memcmp(&restored.limits, &defaults.limits, sizeof defaults.limits) == 0);

  for (unsigned byte = 0; byte < sizeof record; ++byte) {
    for (unsigned bit = 0; bit < 8; ++bit) {
      pd_profile damaged = record;
      ((uint8_t *)&damaged)[byte] ^= (uint8_t)(1u << bit);
      rejects_atomically(&damaged);
    }
  }
  for (unsigned written = 0; written < sizeof record; ++written) {
    pd_profile interrupted;
    memset(&interrupted, 0xFF, sizeof interrupted);
    memcpy(&interrupted, &record, written);
    rejects_atomically(&interrupted);
  }
  /* These records have valid CRCs, but unsupported identifiers or semantics. */
  const uint8_t unsupported[][24] = {
    {0x31,0x50,0x44,0x50,99,0,0xE0,0x2E,0x7C,0x15,3,0,0xF3,0xFD,0x77,1,7,0,0,0,0x7D,0xE2,0x5C,0xF7},
    {0x31,0x50,0x44,0x50,2,0,0xE0,0x2E,0x7C,0x15,3,0,0x83,0xEA,0x77,1,7,0,0,0,0x2A,0x9D,0x44,0x2D},
    {0x31,0x50,0x44,0x50,2,0,0xE0,0x2E,0x7C,0x15,3,0,0xF3,0xFD,0x77,1,0,0,0,0,0x43,0x96,0xBA,0xBE},
  };
  for (unsigned i = 0; i < sizeof unsupported / sizeof unsupported[0]; ++i)
    rejects_atomically(unsupported[i]);

  pd_settings invalid_setup = settings;
  invalid_setup.limits_unlocked = false;
  pd_profile_make(&record, &invalid_setup);
  rejects_atomically(&record);
  invalid_setup = settings;
  invalid_setup.limits.fan_min_rpm = invalid_setup.limits.fan_max_rpm;
  pd_profile_make(&record, &invalid_setup);
  rejects_atomically(&record);
  const uint16_t invalid[][2] = {
    {801, 500}, {15966, 6000}, {12000, 6400}, {2110, 501},
  };
  for (unsigned i = 0; i < sizeof invalid / sizeof invalid[0]; ++i) {
    settings.voltage_mv = invalid[i][0];
    settings.current_ma = invalid[i][1];
    pd_profile_make(&record, &settings);
    rejects_atomically(&record);
  }
  const uint16_t boundaries[][2] = {{802, 0}, {15965, 6350}};
  for (unsigned i = 0; i < sizeof boundaries / sizeof boundaries[0]; ++i) {
    assert(pd_set(&settings, boundaries[i][0], boundaries[i][1]));
    pd_profile_make(&record, &settings);
    assert(pd_profile_read(&record, &restored));
    assert(restored.voltage_mv == boundaries[i][0]);
    assert(restored.current_ma == boundaries[i][1]);
  }
}

static void session_tests(void) {
  pd_session session = {0};
  assert(!pd_session_tick(&session, false, 0, PD_SESSION_QUALIFY_MS));
  assert(!pd_session_tick(&session, true, 10, PD_SESSION_QUALIFY_MS));
  assert(!pd_session_tick(&session, true, 1009, PD_SESSION_QUALIFY_MS));
  assert(pd_session_tick(&session, true, 1010, PD_SESSION_QUALIFY_MS));
  assert(pd_session_tick(&session, true, 1020, PD_SESSION_QUALIFY_MS));

  /* Any readiness interruption starts a new one-second qualification. */
  assert(!pd_session_tick(&session, false, 1100, PD_SESSION_QUALIFY_MS));
  assert(!pd_session_tick(&session, true, 1150, PD_SESSION_QUALIFY_MS));
  assert(!pd_session_tick(&session, true, 2149, PD_SESSION_QUALIFY_MS));
  assert(pd_session_tick(&session, true, 2150, PD_SESSION_QUALIFY_MS));

  /* Qualify across the wrap of the millisecond clock. */
  session = (pd_session){0};
  uint32_t start = UINT32_MAX - 300u;
  assert(!pd_session_tick(&session, true, start, PD_SESSION_QUALIFY_MS));
  assert(!pd_session_tick(&session, true, start + 999u, PD_SESSION_QUALIFY_MS));
  assert(pd_session_tick(&session, true, start + 1000u, PD_SESSION_QUALIFY_MS));
  session = (pd_session){0};
  assert(pd_session_tick(&session, true, 0, 0));
}

int main(void) {
  profile_tests();
  session_tests();
  puts("Profile/session tests passed: corruption, bounds, session timing.");
  return 0;
}
