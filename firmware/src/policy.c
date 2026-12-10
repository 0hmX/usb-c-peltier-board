#include "policy.h"
void pd_defaults(pd_settings *s) {
  *s = (pd_settings){.voltage_mv = PD_DEFAULT_MV, .current_ma = PD_DEFAULT_MA,
    .mode = PD_MODE_FIXED, .target_centi_c = 2000, .kp_ma_per_c = 300, .ki_ma_per_c_s = 5};
}
static bool limits_valid(uint16_t mv, uint16_t ma) {
  return mv >= PD_MIN_MV && mv <= PD_MAX_MV && ma >= PD_MIN_MA && ma <= PD_MAX_MA &&
         mv % 100u == 0u && ma % 50u == 0u && (uint32_t)mv * ma <= PD_MAX_MW * 1000u;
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
uint8_t pd_current_code(uint16_t current_ma) {
  /* A 10 mOhm shunt gives 0.05 A per LSB. Bit7 enables limiting. */
  return (uint8_t)(0x80u | current_ma / 50u);
}

uint16_t pd_input_current_limit(uint16_t input_mv, uint16_t output_mv, uint16_t contract_ma) {
  /* Reserve 8 W at the PD input for the fan converter and logic.
   * Budget the TEC converter at 85% efficiency and round down to a DAC step.
   * TPS26630 ILIM is at least 4.185 A at 4.02 kΩ, before resistor tolerance. */
  uint16_t input_ma = contract_ma < 4100u ? contract_ma : 4100u;
  uint32_t input_uw = (uint32_t)input_ma * input_mv;
  if (input_uw <= 8000000u || output_mv < PD_MIN_MV) return 0;
  uint32_t output_uw = (input_uw - 8000000u) / 100u * 85u;
  uint32_t ma = output_uw / output_mv;
  return (uint16_t)(ma > PD_MAX_MA ? PD_MAX_MA : ma / 50u * 50u);
}
