#include "policy.h"
#include "session.h"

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

const char *const pd_check_names[PD_CHECK_COUNT] = {
  "budget", "pd-window", "pd-fault", "interlock-test", "delivery", "driver-fault",
  "output-present", "output-limit", "hot-cutoff", "cold-cutoff", "cold-floor", "probes",
  "response", "pilot", "input-efuse", "autostart", "core0-stall",
};
static const pd_runtime_limits default_runtime = {
  .checks = PD_CHECK_BIT(PD_CHECK_AUTOSTART) - 1u,
  .input_ma = 4100, .reserve_mw = 6000, .efficiency_pct = 85,
  .pd_min_mv = 18000, .pd_max_mv = 22000, .pd_qualify_ms = PD_SESSION_QUALIFY_MS,
  .pilot_start_ma = 1500, .slew_ma_per_s = 100, .temp_drive_floor_ma = PD_MIN_MA,
  .probe_age_ms = PD_PROBE_AGE_MS, .probe_failures = PD_PROBE_FAILURES,
};

void pd_defaults(pd_settings *s) {
  *s = (pd_settings){.voltage_mv = PD_DEFAULT_MV, .current_ma = PD_DEFAULT_MA,
    .mode = PD_MODE_FIXED, .target_centi_c = 2000, .kp_ma_per_c = 300, .ki_ma_per_c_s = 5,
    .limits = default_limits, .runtime = default_runtime};
}
bool pd_electrical_in_band(uint16_t mv, uint16_t ma) {
  return mv >= PD_MIN_MV && mv <= PD_MAX_MV && ma >= PD_MIN_MA && ma <= PD_MAX_MA &&
         mv % 100u == 0u && ma % 50u == 0u;
}
bool pd_gains_in_band(uint16_t kp, uint16_t ki) { return kp <= PD_MAX_KP && ki && ki <= PD_MAX_KI; }
static bool temperature_valid(int16_t cc) { return cc >= PD_PROBE_MIN_CC && cc <= PD_PROBE_MAX_CC; }

bool pd_settings_valid(const pd_settings *s) {
  const pd_setup_limits *l = &s->limits;
  const pd_runtime_limits *r = &s->runtime;
  return s->voltage_mv >= PD_MIN_REF_MV && s->voltage_mv <= PD_MAX_REF_MV &&
         s->current_ma <= PD_MAX_REF_MA && s->current_ma % 50u == 0u &&
         (s->mode == PD_MODE_FIXED || s->mode == PD_MODE_TEMP) &&
         temperature_valid(l->hot_cutoff_cc) && temperature_valid(l->cold_floor_cc) &&
         temperature_valid(l->cold_cutoff_cc) && temperature_valid(l->temp_min_cc) &&
         temperature_valid(l->temp_max_cc) && l->temp_min_cc <= l->temp_max_cc &&
         (!pd_check_enabled(s, PD_CHECK_COLD_CUTOFF) || l->temp_max_cc <= l->cold_cutoff_cc) &&
         (!(pd_check_enabled(s, PD_CHECK_COLD_CUTOFF) && pd_check_enabled(s, PD_CHECK_COLD_FLOOR)) ||
          l->cold_floor_cc < l->cold_cutoff_cc) &&
         s->target_centi_c == pd_clamp_target(l, s->target_centi_c) &&
         l->fan_mode <= PD_FAN_OFF && l->fan_min_rpm && l->fan_min_rpm < l->fan_max_rpm &&
         l->pilot_ma <= PD_MAX_REF_MA && l->pilot_ma % 50u == 0u && l->pilot_mw &&
         l->rise_low_hot <= l->rise_hot && l->rise_low_gap <= l->rise_gap &&
         l->timeout_s <= l->warm_timeout_s && l->step_initial_hot <= l->step_hot &&
         r->pd_min_mv <= r->pd_max_mv && r->efficiency_pct <= 100 &&
         r->pilot_start_ma <= PD_MAX_REF_MA && r->pilot_start_ma % 50u == 0u &&
         r->temp_drive_floor_ma <= PD_MAX_REF_MA && r->temp_drive_floor_ma % 50u == 0u &&
         r->probe_failures <= UINT8_MAX;
}
bool pd_defaults_band(const pd_settings *s) {
  const pd_setup_limits *l = &s->limits;
  const pd_runtime_limits *r = &s->runtime, *dr = &default_runtime;
  if (!pd_electrical_in_band(s->voltage_mv, s->current_ma) ||
      !pd_gains_in_band(s->kp_ma_per_c, s->ki_ma_per_c_s) ||
      s->core0_stall_disabled || r->checks != dr->checks || r->input_ma > dr->input_ma || r->reserve_mw < dr->reserve_mw ||
      r->efficiency_pct > dr->efficiency_pct || r->pd_min_mv < dr->pd_min_mv ||
      r->pd_max_mv > dr->pd_max_mv || r->pd_qualify_ms < dr->pd_qualify_ms ||
      r->pilot_start_ma > dr->pilot_start_ma || !r->slew_ma_per_s || r->slew_ma_per_s > dr->slew_ma_per_s ||
      r->temp_drive_floor_ma != dr->temp_drive_floor_ma || !r->probe_age_ms || r->probe_age_ms > dr->probe_age_ms ||
      !r->probe_failures || r->probe_failures > dr->probe_failures) return false;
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
  return pd_settings_valid(s) && (s->limits_unlocked || pd_defaults_band(s));
}
bool pd_set(pd_settings *s, uint16_t mv, uint16_t ma) {
  if (!s->limits_unlocked && !pd_electrical_in_band(mv, ma)) return false;
  s->voltage_mv = mv < PD_MIN_REF_MV ? PD_MIN_REF_MV : mv > PD_MAX_REF_MV ? PD_MAX_REF_MV : mv;
  s->current_ma = ma > PD_MAX_REF_MA ? PD_MAX_REF_MA : ma / 50u * 50u;
  return true;
}
uint16_t pd_temp_drive_floor(const pd_settings *s) {
  return s->runtime.temp_drive_floor_ma < s->current_ma ? s->runtime.temp_drive_floor_ma : s->current_ma;
}
uint16_t pd_reference_code(uint16_t voltage_mv) {
  /* TI: Vref = 45 mV + code * 0.5645 mV; Vout = Vref / 0.0752.
   * Round down so quantization never exceeds the selected voltage. */
  if (voltage_mv < PD_MIN_REF_MV) voltage_mv = PD_MIN_REF_MV;
  if (voltage_mv > PD_MAX_REF_MV) voltage_mv = PD_MAX_REF_MV;
  return (uint16_t)(((uint32_t)voltage_mv * 752u - 450000u) / 5645u);
}
uint16_t pd_reference_mv(uint16_t code) {
  return (uint16_t)((450000u + code * 5645u + 751u) / 752u);
}
uint8_t pd_current_code(uint16_t current_ma) {
  /* A 10 mOhm shunt gives 0.05 A per LSB. Bit7 enables limiting. */
  if (current_ma > PD_MAX_REF_MA) current_ma = PD_MAX_REF_MA;
  return (uint8_t)(0x80u | current_ma / 50u);
}

static uint32_t output_budget_uw(const pd_settings *s, uint16_t input_mv) {
  /* Defaults model the fan and logic reserve and measured-input derating.
   * See docs/general-pd-driver.md. */
  const pd_runtime_limits *r = &s->runtime;
  uint32_t input_uw = (uint32_t)r->input_ma * input_mv;
  uint32_t reserve_uw = (uint32_t)r->reserve_mw * 1000u;
  return input_uw > reserve_uw ? (input_uw - reserve_uw) / 100u * r->efficiency_pct : 0;
}

uint16_t pd_input_current_limit(const pd_settings *s, uint16_t input_mv, uint16_t output_mv) {
  if (!pd_check_enabled(s, PD_CHECK_BUDGET)) return PD_MAX_REF_MA;
  if (output_mv < PD_MIN_REF_MV) return 0;
  uint32_t ma = output_budget_uw(s, input_mv) / output_mv;
  return (uint16_t)(ma > PD_MAX_REF_MA ? PD_MAX_REF_MA : ma / 50u * 50u);
}

pd_drive pd_budget_drive(const pd_settings *s, uint16_t input_mv, pd_drive ceilings, uint16_t load_mohm) {
  uint16_t conservative = pd_input_current_limit(s, input_mv, ceilings.mv);
  if (ceilings.ma <= conservative) return ceilings;
  if (!load_mohm) return (pd_drive){ceilings.mv, conservative};

  /* Find the highest DAC current step the estimated load can use. Allow
   * 5% headroom when predicting its voltage. The final REF is capped by
   * the power budget independently of the accuracy of this estimate. */
  unsigned low = conservative / 50u, high = ceilings.ma / 50u;
  uint32_t budget = output_budget_uw(s, input_mv);
  while (low < high) {
    unsigned step = (low + high + 1u) / 2u;
    uint32_t ma = step * 50u;
    uint32_t loaded_mv = (load_mohm * ma + 999u) / 1000u;
    loaded_mv = (loaded_mv * 105u + 99u) / 100u;
    uint32_t mv = loaded_mv < ceilings.mv ? loaded_mv : ceilings.mv;
    if (mv < PD_MIN_REF_MV) mv = PD_MIN_REF_MV;
    if (mv * ma <= budget) low = step;
    else high = step - 1u;
  }
  uint16_t ma = (uint16_t)(low * 50u);
  uint32_t mv = ma ? budget / ma : ceilings.mv;
  return (pd_drive){mv < ceilings.mv ? (uint16_t)mv : ceilings.mv, ma};
}
