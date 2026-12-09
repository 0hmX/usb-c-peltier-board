#include "thermal_control.h"

#define SLEW_MA_PER_S 100.0f
#define DWELL_MS 10000u
#define PULSE_CREDIT (PD_MIN_MA * (DWELL_MS / 1000.0f))

static float min(float a, float b) { return a < b ? a : b; }
static float max(float a, float b) { return a > b ? a : b; }
static float clamp(float value, float low, float high) { return min(max(value, low), high); }

void pd_thermal_reset(pd_thermal_control *c, uint32_t now) {
  *c = (pd_thermal_control){.updated_at = now, .switched_at = now};
}

uint16_t pd_thermal_step(pd_thermal_control *c, const pd_settings *s, int16_t cold_sixteenths_c, uint32_t now) {
  float seconds = (now - c->updated_at) / 1000.0f;
  c->updated_at = now;
  float ceiling = min(s->current_ma, PD_MAX_MW * 1000u / s->voltage_mv);
  bool on = c->drive_ma != 0;
  float up = min(c->demand_ma + SLEW_MA_PER_S * seconds, on ? ceiling : PD_MIN_MA);
  float down = max(0, c->demand_ma - SLEW_MA_PER_S * seconds);
  float error = cold_sixteenths_c / 16.0f - s->target_centi_c / 100.0f;
  float proportional = s->kp_ma_per_c * error;
  float change = s->ki_ma_per_c_s * error * seconds;
  float raw = proportional + c->integral_ma;
  /* Only integrate the portion that can move the demand within the
   * saturation and slew bounds. Leave stored bias intact until it unwinds. */
  change = clamp(change, min(0, down - raw), max(0, up - raw));
  c->integral_ma = clamp(c->integral_ma + change, 0, ceiling);
  c->demand_ma = clamp(proportional + c->integral_ma, down, up);

  /* Track requested minus delivered floor-current charge in mA·s. A pulse
   * becomes due when enough charge has accumulated for a minimum on time. */
  bool sustained = c->demand_ma >= PD_MIN_MA;
  c->pulse_credit = sustained ? 0 : clamp(c->pulse_credit +
    (c->demand_ma - (on ? PD_MIN_MA : 0)) * seconds, 0, PULSE_CREDIT);
  bool next_on = sustained || (on ? c->pulse_credit > 0 : c->pulse_credit >= PULSE_CREDIT);
  if (on != next_on && now - c->switched_at >= DWELL_MS) {
    c->switched_at = now;
    on = next_on;
  }
  c->drive_ma = on ? (uint16_t)max(PD_MIN_MA, c->demand_ma) / 50u * 50u : 0;
  return c->drive_ma;
}
