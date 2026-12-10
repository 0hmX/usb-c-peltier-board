#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "policy.h"
#include "profile.h"
#include "session.h"

static void rejects_atomically(const pd_profile *record) {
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
  settings.target_centi_c = 1000;
  settings.allow_subambient = true;
  settings.kp_ma_per_c = 375;
  settings.ki_ma_per_c_s = 7;
  pd_profile record;
  pd_profile_make(&record, &settings);
  /* Golden CRC generated independently by Python zlib over the wire bytes. */
  assert(sizeof record == 24 && record.version == 3 && record.crc == 0x917EF3E8u);
  assert(pd_profile_read(&record, &restored));
  assert(restored.voltage_mv == 12000 && restored.current_ma == 5500);
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == 1000 && restored.allow_subambient);
  assert(restored.kp_ma_per_c == 375 && restored.ki_ma_per_c_s == 7);

  const pd_profile v2 = {0x50445031u, 2, 12000, 5500, 3, -525, 375, 7, 0, 0x236DAEFAu};
  assert(pd_profile_read(&v2, &restored));
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == 1000 && !restored.allow_subambient);
  const pd_profile v3_hot_target = {0x50445031u, 3, 12000, 5500, 7, 12500, 375, 7, 0, 0xDA970A15u};
  assert(pd_profile_read(&v3_hot_target, &restored));
  assert(restored.mode == PD_MODE_TEMP && restored.target_centi_c == 5000 && restored.allow_subambient);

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
  const pd_profile unsupported[] = {
    {0x50445031u, 4, 12000, 5500, 3, -525, 375, 7, 0, 0x70FCC71Eu},
    {0x50445031u, 2, 12000, 5500, 3, -5501, 375, 7, 0, 0x2D449D2Au},
    {0x50445031u, 2, 12000, 5500, 3, -525, 375, 0, 0, 0xBEBA9643u},
  };
  for (unsigned i = 0; i < sizeof unsupported / sizeof unsupported[0]; ++i)
    rejects_atomically(&unsupported[i]);
  const uint16_t invalid[][2] = {
    {2000, 500}, {15000, 6000}, {12000, 6050}, {2110, 500}, {12000, 501},
  };
  for (unsigned i = 0; i < sizeof invalid / sizeof invalid[0]; ++i) {
    settings.voltage_mv = invalid[i][0];
    settings.current_ma = invalid[i][1];
    pd_profile_make(&record, &settings);
    rejects_atomically(&record);
  }
  const uint16_t boundaries[][2] = {{2100, 500}, {15000, 4800}, {12000, 6000}};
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
  assert(!pd_session_tick(&session, false, 0));
  assert(!pd_session_tick(&session, true, 10));
  assert(!pd_session_tick(&session, true, 1009));
  assert(pd_session_tick(&session, true, 1010));
  assert(pd_session_tick(&session, true, 1020));

  /* Any readiness interruption starts a new one-second qualification. */
  assert(!pd_session_tick(&session, false, 1100));
  assert(!pd_session_tick(&session, true, 1150));
  assert(!pd_session_tick(&session, true, 2149));
  assert(pd_session_tick(&session, true, 2150));

  /* PD qualification still runs for a subsequent explicit RUN when latched. */
  session = (pd_session){.safety_latched = true};
  uint32_t start = UINT32_MAX - 300u;
  assert(!pd_session_tick(&session, true, start));
  assert(!pd_session_tick(&session, true, start + 999u));
  assert(pd_session_tick(&session, true, start + 1000u));
  assert(session.safety_latched);
}

int main(void) {
  profile_tests();
  session_tests();
  puts("Profile/session tests passed: corruption, bounds, session timing and safety latches.");
  return 0;
}
