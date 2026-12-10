#include "policy.h"

static const pd_setup_limits default_limits = {
  .hot_cutoff_cc = PD_HOT_DEFAULT_CC,
  .cold_floor_cc = PD_FLOOR_DEFAULT_CC, .cold_cutoff_cc = PD_COLD_DEFAULT_CC,
  .temp_min_cc = PD_FLOOR_DEFAULT_CC, .temp_max_cc = PD_COLD_DEFAULT_CC,
  .fan_mode = PD_FAN_REQUIRED, .fan_min_rpm = 600, .fan_max_rpm = 4400,
  .pilot_ma = 2500, .pilot_mw = 15000,
  .rise_hot = 12, .rise_gap = 16, .rise_low_hot = 2, .rise_low_gap = 8,
  .response_j = 10, .timeout_s = 45, .warm_timeout_s = 75,
  .detach_hot = 128, .detach_gap = 64, .flat_gap = 32, .flat_motion = 8,
  .step_hot = 12, .step_initial_hot = 4, .step_cold = 48,
};

void pd_defaults(pd_settings *s) {
  *s = (pd_settings){.voltage_mv = PD_DEFAULT_MV, .current_ma = PD_DEFAULT_MA,
    .mode = PD_MODE_FIXED, .target_centi_c = 2000, .kp_ma_per_c = 300, .ki_ma_per_c_s = 5,
    .limits = default_limits};
}
static bool electrical_valid(uint16_t mv, uint16_t ma) {
  return mv >= PD_MIN_MV && mv <= PD_MAX_MV && ma >= PD_MIN_MA && ma <= PD_MAX_MA &&
         mv % 100u == 0u && ma % 50u == 0u;
}
bool pd_setup_limits_valid(const pd_setup_limits *l) {
  return l->hot_cutoff_cc >= 3000 && l->hot_cutoff_cc <= PD_LIMIT_MAX_CC &&
         l->cold_floor_cc >= PD_PROBE_MIN_CC && l->cold_floor_cc <= 4000 &&
         l->cold_cutoff_cc >= 1500 && l->cold_cutoff_cc <= PD_LIMIT_MAX_CC &&
         l->cold_floor_cc < l->cold_cutoff_cc &&
         l->temp_min_cc >= PD_PROBE_MIN_CC && l->temp_min_cc <= l->temp_max_cc &&
         l->temp_max_cc <= l->cold_cutoff_cc &&
         l->fan_mode <= PD_FAN_OFF && l->fan_min_rpm >= 100 && l->fan_max_rpm <= 12000 &&
         l->fan_min_rpm < l->fan_max_rpm &&
         l->pilot_ma >= PD_MIN_MA && l->pilot_ma <= PD_MAX_MA && l->pilot_ma % 50u == 0 &&
         l->pilot_mw >= 1500 && l->pilot_mw <= 30000 &&
         l->rise_hot >= 1 && l->rise_hot <= 64 && l->rise_gap >= 1 && l->rise_gap <= 128 &&
         l->rise_low_hot >= 1 && l->rise_low_hot <= l->rise_hot &&
         l->rise_low_gap >= 1 && l->rise_low_gap <= l->rise_gap &&
         l->response_j >= 1 && l->response_j <= 100 &&
         l->timeout_s >= 10 && l->timeout_s <= l->warm_timeout_s && l->warm_timeout_s <= 120 &&
         l->detach_hot >= 16 && l->detach_hot <= 256 && l->detach_gap >= 16 && l->detach_gap <= 256 &&
         l->flat_gap >= 1 && l->flat_gap <= 128 && l->flat_motion >= 1 && l->flat_motion <= 32 &&
         l->step_hot >= 1 && l->step_hot <= 64 &&
         l->step_initial_hot >= 1 && l->step_initial_hot <= l->step_hot &&
         l->step_cold >= 16 && l->step_cold <= 128;
}
bool pd_setup_limits_safe(const pd_setup_limits *l) {
  const pd_setup_limits *d = &default_limits;
  return l->hot_cutoff_cc <= d->hot_cutoff_cc && l->cold_cutoff_cc <= d->cold_cutoff_cc &&
         l->cold_floor_cc >= d->cold_floor_cc && l->temp_min_cc >= d->temp_min_cc &&
         l->temp_max_cc <= d->temp_max_cc && l->fan_mode == PD_FAN_REQUIRED &&
         l->fan_min_rpm >= d->fan_min_rpm && l->fan_max_rpm <= d->fan_max_rpm &&
         l->pilot_ma <= d->pilot_ma && l->pilot_mw <= d->pilot_mw &&
         l->rise_hot >= d->rise_hot && l->rise_gap >= d->rise_gap &&
         l->rise_low_hot >= d->rise_low_hot && l->rise_low_gap >= d->rise_low_gap &&
         l->response_j >= d->response_j && l->timeout_s <= d->timeout_s &&
         l->warm_timeout_s <= d->warm_timeout_s && l->detach_hot <= d->detach_hot &&
         l->detach_gap <= d->detach_gap && l->flat_gap >= d->flat_gap &&
         l->flat_motion >= d->flat_motion && l->step_hot >= d->step_hot &&
         l->step_initial_hot >= d->step_initial_hot && l->step_cold <= d->step_cold;
}
int16_t pd_clamp_target(const pd_setup_limits *l, int16_t target) {
  if (target < l->temp_min_cc) return l->temp_min_cc;
  if (target > l->temp_max_cc) return l->temp_max_cc;
  return target;
}
bool pd_valid(const pd_settings *s) {
  return electrical_valid(s->voltage_mv, s->current_ma) &&
         (s->mode == PD_MODE_FIXED || s->mode == PD_MODE_TEMP) &&
         pd_setup_limits_valid(&s->limits) &&
         (s->limits_unlocked || pd_setup_limits_safe(&s->limits)) &&
         s->target_centi_c == pd_clamp_target(&s->limits, s->target_centi_c) &&
         s->kp_ma_per_c <= PD_MAX_KP && s->ki_ma_per_c_s > 0 && s->ki_ma_per_c_s <= PD_MAX_KI;
}
bool pd_set(pd_settings *s, uint16_t mv, uint16_t ma) {
  if (!electrical_valid(mv, ma)) return false;
  s->voltage_mv = mv;
  s->current_ma = ma;
  return true;
}
uint16_t pd_reference_code(uint16_t voltage_mv) {
  /* TI: Vref = 45 mV + code * 0.5645 mV; Vout = Vref / 0.0752.
   * Round down so quantization never exceeds the selected voltage. */
  return (uint16_t)(((uint32_t)voltage_mv * 752u - 450000u) / 5645u);
}
uint16_t pd_reference_mv(uint16_t code) {
  return (uint16_t)((450000u + code * 5645u + 751u) / 752u);
}
uint8_t pd_current_code(uint16_t current_ma) {
  /* A 10 mOhm shunt gives 0.05 A per LSB. Bit7 enables limiting. */
  return (uint8_t)(0x80u | current_ma / 50u);
}

static uint32_t output_budget_uw(uint16_t input_mv) {
  /* Reserve 6 W: 12 V × 0.30 A fan / 80% = 4.5 W, plus 5 V × 0.20 A
   * for logic and converter bias / 80% = 1.25 W, plus 0.25 W for PD
   * control, protection and rounding. See docs/general-pd-driver.md.
   * Use 85% for the TEC stage, below its typical buck efficiency. */
  uint32_t input_uw = 4100u * input_mv; /* Below the minimum TPS26630 ILIM. */
  return input_uw > 6000000u ? (input_uw - 6000000u) / 100u * 85u : 0;
}

uint16_t pd_input_current_limit(uint16_t input_mv, uint16_t output_mv) {
  if (output_mv < PD_MIN_REF_MV) return 0;
  uint32_t ma = output_budget_uw(input_mv) / output_mv;
  return (uint16_t)(ma > PD_MAX_MA ? PD_MAX_MA : ma / 50u * 50u);
}

pd_drive pd_budget_drive(uint16_t input_mv, pd_drive ceilings, uint16_t load_mohm) {
  uint16_t conservative = pd_input_current_limit(input_mv, ceilings.mv);
  if (ceilings.ma <= conservative) return ceilings;
  if (!load_mohm || conservative < PD_MIN_MA) return (pd_drive){ceilings.mv, conservative};

  /* Find the highest DAC current step the estimated load can use. Allow
   * 5% headroom when predicting its voltage. The final REF is capped by
   * the power budget independently of the accuracy of this estimate. */
  unsigned low = conservative / 50u, high = ceilings.ma / 50u;
  uint32_t budget = output_budget_uw(input_mv);
  while (low < high) {
    unsigned step = (low + high + 1u) / 2u;
    uint32_t ma = step * 50u;
    uint32_t loaded_mv = (load_mohm * ma + 999u) / 1000u;
    loaded_mv = (loaded_mv * 105u + 99u) / 100u;
    uint32_t mv = loaded_mv < ceilings.mv ? loaded_mv : ceilings.mv;
    if (mv * ma <= budget) low = step;
    else high = step - 1u;
  }
  uint16_t ma = (uint16_t)(low * 50u);
  uint32_t mv = budget / ma;
  return (pd_drive){mv < ceilings.mv ? (uint16_t)mv : ceilings.mv, ma};
}
