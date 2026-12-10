#include "policy.h"
void pd_defaults(pd_settings *s) {
  *s = (pd_settings){.voltage_mv = PD_DEFAULT_MV, .current_ma = PD_DEFAULT_MA,
    .mode = PD_MODE_FIXED, .target_centi_c = 2000, .kp_ma_per_c = 300, .ki_ma_per_c_s = 5};
}
static bool limits_valid(uint16_t mv, uint16_t ma) {
  return mv >= PD_MIN_MV && mv <= PD_MAX_MV && ma >= PD_MIN_MA && ma <= PD_MAX_MA &&
         mv % 100u == 0u && ma % 50u == 0u;
}
bool pd_valid(const pd_settings *s) {
  return limits_valid(s->voltage_mv, s->current_ma) &&
         (s->mode == PD_MODE_FIXED || s->mode == PD_MODE_TEMP) &&
         s->target_centi_c >= PD_TARGET_MIN_CC && s->target_centi_c <= PD_TARGET_MAX_CC &&
         s->kp_ma_per_c <= PD_MAX_KP && s->ki_ma_per_c_s > 0 && s->ki_ma_per_c_s <= PD_MAX_KI;
}
bool pd_set(pd_settings *s, uint16_t mv, uint16_t ma) {
  if (!limits_valid(mv, ma)) return false;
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
