#include "thermal_control.h"

static float min(float a, float b) { return a < b ? a : b; }
static float max(float a, float b) { return a > b ? a : b; }
static float clamp(float value, float low, float high) { return min(max(value, low), high); }

void pd_thermal_reset(pd_thermal_control *c, uint32_t now) {
  *c = (pd_thermal_control){.updated_at = now};
}

void pd_thermal_step(pd_thermal_control *c, const pd_settings *s, uint16_t ceiling_ma,
                     int16_t cold_sixteenths_c, uint32_t now) {
  float seconds = (now - c->updated_at) / 1000.0f;
  c->updated_at = now;
  float slew_ma = s->runtime.slew_ma_per_s ? s->runtime.slew_ma_per_s * seconds : ceiling_ma;
  float up = min(c->demand_ma + slew_ma, ceiling_ma);
  float down = clamp(c->demand_ma - slew_ma, 0, up);
  float error = cold_sixteenths_c / 16.0f - s->target_centi_c / 100.0f;
  float proportional = s->kp_ma_per_c * error;
  float change = s->ki_ma_per_c_s * error * seconds;
  float raw = proportional + c->integral_ma;
  /* Only integrate the portion that can move the demand within the
   * saturation and slew bounds. Leave stored bias intact until it unwinds. */
  change = clamp(change, min(0, down - raw), max(0, up - raw));
  c->integral_ma = clamp(c->integral_ma + change, 0, ceiling_ma);
  c->demand_ma = clamp(proportional + c->integral_ma, down, up);
}
