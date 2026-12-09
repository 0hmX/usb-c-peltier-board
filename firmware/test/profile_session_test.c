#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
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
  pd_session session;
  pd_session_init(&session, false, false);
  assert(!pd_session_tick(&session, true, false, 0));
  assert(!pd_session_tick(&session, true, false, 10000));
  pd_session_init(&session, true, false);
  assert(!pd_session_tick(&session, false, true, 0));
  assert(!pd_session_tick(&session, true, true, 10));
  assert(!pd_session_tick(&session, true, true, 1009));
  assert(pd_session_tick(&session, true, true, 1010));
  assert(session.pending); /* Wait for additional startup checks. */
  assert(pd_session_tick(&session, true, true, 1020));
  pd_session_cancel(&session);
  assert(!pd_session_tick(&session, true, true, 100000));

  /* A short readiness interruption restarts the qualification interval. */
  pd_session_init(&session, true, false);
  assert(!pd_session_tick(&session, true, true, 0));
  assert(!pd_session_tick(&session, false, true, 900));
  assert(!pd_session_tick(&session, true, true, 950));
  assert(!pd_session_tick(&session, true, true, 1949));
  assert(pd_session_tick(&session, true, true, 1950));

  /* STOP/SET/SAVE cancellation holds within the existing PD session. */
  pd_session_cancel(&session);
  assert(!pd_session_tick(&session, true, true, 5000));
  assert(!pd_session_tick(&session, false, true, 6000));
  assert(!pd_session_tick(&session, false, true, 6499));
  assert(!pd_session_tick(&session, true, true, 6500));
  assert(!pd_session_tick(&session, true, true, 7500));
  assert(!pd_session_tick(&session, false, true, 8000));
  assert(!pd_session_tick(&session, false, true, 8999));
  assert(!session.pending);
  assert(!pd_session_tick(&session, false, true, 9000));
  assert(session.pending);
  assert(!pd_session_tick(&session, true, true, 9001));
  assert(pd_session_tick(&session, true, true, 10001));

  /* A source loss allows a later valid session; a protective fault does not. */
  pd_session_fault(&session, false);
  assert(!pd_session_tick(&session, false, true, 11000));
  assert(!pd_session_tick(&session, false, true, 12000));
  assert(!pd_session_tick(&session, true, true, 12001));
  assert(pd_session_tick(&session, true, true, 13001));
  pd_session_fault(&session, true);
  pd_session_fault(&session, false); /* Source loss cannot clear a safety latch. */
  assert(!pd_session_tick(&session, false, true, 14000));
  assert(!pd_session_tick(&session, false, true, 15000));
  assert(!pd_session_tick(&session, true, true, 15001));
  assert(!pd_session_tick(&session, true, true, 20000));
  assert(session.safety_latched && !session.pending);
  pd_session_clear(&session);
  assert(!session.safety_latched && !session.pending);
  assert(!pd_session_tick(&session, true, true, 22000));
  assert(!pd_session_tick(&session, false, true, 23000));
  assert(!pd_session_tick(&session, false, true, 24000));
  assert(!pd_session_tick(&session, true, true, 24001));
  assert(pd_session_tick(&session, true, true, 25001));
  pd_session_init(&session, true, true);
  assert(!pd_session_tick(&session, true, true, 0));
  assert(!pd_session_tick(&session, true, true, 10000));

  /* Unsigned millisecond rollover preserves both one-second boundaries. */
  uint32_t start = UINT32_MAX - 300u;
  pd_session_init(&session, true, false);
  assert(!pd_session_tick(&session, true, true, start));
  assert(!pd_session_tick(&session, true, true, start + 999u));
  assert(pd_session_tick(&session, true, true, start + 1000u));
  pd_session_init(&session, true, false);
  assert(!pd_session_tick(&session, true, true, start - 2000u));
  assert(pd_session_tick(&session, true, true, start - 1000u));
  pd_session_fault(&session, false);
  assert(!pd_session_tick(&session, false, true, start));
  assert(!pd_session_tick(&session, false, true, start + 999u));
  assert(!session.pending);
  assert(!pd_session_tick(&session, false, true, start + 1000u));
  assert(session.pending);
  assert(!pd_session_tick(&session, true, true, start + 1001u));
  assert(pd_session_tick(&session, true, true, start + 2001u));
}

int main(void) {
  profile_tests();
  session_tests();
  puts("Profile/session tests passed: corruption, bounds, session timing and safety latches.");
  return 0;
}
