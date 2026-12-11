#include "thermal_control.h"

#define DEMAND_ON_MA 100.0f
#define DEMAND_OFF_MA 50.0f

static float min(float a, float b) { return a < b ? a : b; }
static float max(float a, float b) { return a > b ? a : b; }
static float clamp(float value, float low, float high) { return min(max(value, low), high); }

void pd_thermal_reset(pd_thermal_control *c, uint32_t now) {
  *c = (pd_thermal_control){.updated_at = now};
}

void pd_thermal_step(pd_thermal_control *c, const pd_settings *s, uint16_t ceiling_ma,
                     int16_t cold_sixteenths_c, uint32_t now) {
  float seconds = (now - c->updated_at) / 1000.0f;
  if (seconds == 0) return;
  c->updated_at = now;

  /* Positive demand cools the controlled probe. Differentiate its measurement
   * with a one-second filter so setpoint changes produce no derivative kick. */
  float measured = cold_sixteenths_c / 16.0f;
  if (c->has_sample) {
    float rate = (measured - c->previous_c) / seconds;
    c->rate_c_per_s += seconds / (1.0f + seconds) * (rate - c->rate_c_per_s);
  }
  c->previous_c = measured;
  c->has_sample = true;

  float error = measured - s->target_centi_c / 100.0f;
  float proportional_derivative = s->kp_ma_per_c * error + s->kd_ma_s_per_c * c->rate_c_per_s;
  float ceiling = ceiling_ma;
  float raw = proportional_derivative + c->integral_ma;
  float change = s->ki_ma_per_c_s * error * seconds;
  /* Integrate only where it can move the output within either current limit. */
  change = clamp(change, min(0, -ceiling - raw), max(0, ceiling - raw));
  c->integral_ma = clamp(c->integral_ma + change, -ceiling, ceiling);
  raw = clamp(proportional_derivative + c->integral_ma, -ceiling, ceiling);

  float cool_threshold = c->demand_ma > 0 ? DEMAND_OFF_MA : DEMAND_ON_MA;
  float heat_threshold = c->demand_ma < 0 ? DEMAND_OFF_MA : DEMAND_ON_MA;
  c->demand_ma = raw >= cool_threshold || raw <= -heat_threshold ? raw : 0;
}
