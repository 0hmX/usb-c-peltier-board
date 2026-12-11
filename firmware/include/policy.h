#ifndef GENERAL_PD_POLICY_H
#define GENERAL_PD_POLICY_H
#include "pd_sink.h"
#include <stdbool.h>
#include <stdint.h>
#define PD_MIN_MV 2100u
#define PD_MIN_REF_MV 802u /* First DAC step at or above 0.8 V, rounded up to mV. */
#define PD_MAX_REF_MV 15965u /* Rounded-up mV at the last DAC step. */
#define PD_MAX_REF_MA 6350u
/* Input current the budget may use: a 5 A charger's full offer, below the
 * TPS26630 eFuse's minimum limit (3.09 kOhm ILIM: 18 / 3.09 = 5.83 A, -7% = 5.42 A). */
#define PD_INPUT_MAX_MA 5000u
/* Assumed TPS55289 efficiency, matching the previous fixed-contract budget. */
#define PD_CONVERTER_EFFICIENCY_PCT 85u
#define PD_MAX_MV 15000u
#define PD_MIN_MA 500u
#define PD_MAX_MA 6000u
#define PD_DEFAULT_MV 12000u
#define PD_DEFAULT_MA 3000u
#define PD_PROBE_MIN_CC (-5500)
#define PD_PROBE_MAX_CC 12500
#define PD_PROBE_AGE_MS 2000u
#define PD_PROBE_FAILURES 2u
#define PD_HOT_DEFAULT_CC 5500
#define PD_COLD_DEFAULT_CC 5000
#define PD_TEMP_MIN_DEFAULT_CC 1000
#define PD_MAX_KP 2000u
#define PD_MAX_KI 200u
#define PD_MAX_KD 2000u
#define PD_DEFAULT_KD 100u
#define PD_DEFAULT_SLEW_MA_PER_S 500u
#define TPS_ADDRESS 0x75u
#define TPS_IOUT_LIMIT 0x02u
#define TPS_MODE_REG 0x06u
#define TPS_MODE_OFF 0x30u
#define TPS_MODE_ON 0xB0u
#define TPS_INTERNAL_FB 0x02u
#define TPS_CDC_FAULTS 0xA0u /* 1 enables SC/OVP indication; OCP is normal CC. */
#define TPS_FATAL_STATUS 0xA0u

typedef enum { PD_MODE_FIXED, PD_MODE_TEMP } pd_mode;
typedef enum { PD_POLARITY_COOL, PD_POLARITY_HEAT } pd_polarity;
typedef enum { PD_FAN_REQUIRED, PD_FAN_ANY, PD_FAN_OFF } pd_fan_mode;
typedef struct { uint16_t mv, ma; } pd_drive;
typedef enum {
  /* Values are the bit positions in existing profile records. */
  PD_CHECK_BUDGET, PD_CHECK_PD_WINDOW, PD_CHECK_FAN_VOLTAGE,
  PD_CHECK_DELIVERY = 4, PD_CHECK_DRIVER_FAULT, PD_CHECK_OUTPUT_PRESENT, PD_CHECK_OUTPUT_LIMIT,
  PD_CHECK_HOT_CUTOFF, PD_CHECK_COLD_CUTOFF, PD_CHECK_PROBES = 11,
  PD_CHECK_INPUT_EFUSE = 14, PD_CHECK_CORE0_STALL = 16, PD_CHECK_COUNT
} pd_check;
#define PD_CHECK_BIT(check) (1u << (check))
#define PD_PROFILE_CHECK_MASK 0x4BF7u
extern const char *const pd_check_names[PD_CHECK_COUNT];
typedef struct {
  uint16_t checks, margin_pct, reserve_mw, reserved_budget;
  uint16_t pd_min_mv, pd_max_mv, pd_qualify_ms;
  uint16_t reserved, slew_ma_per_s, temp_drive_floor_ma;
  uint16_t probe_age_ms, probe_failures;
} pd_runtime_limits;
/* Fixed-width fields are also used in the v4 flash record. Temperature
 * limits are centi-degrees, and response deltas are DS18B20 steps (1/16 C). */
typedef struct {
  int16_t hot_cutoff_cc, reserved_cold, cold_cutoff_cc, temp_min_cc, temp_max_cc;
  uint16_t fan_mode, fan_min_rpm, fan_max_rpm;
  uint16_t reserved[16];
} pd_setup_limits;
typedef struct {
  uint16_t voltage_mv, current_ma;
  pd_mode mode;
  pd_polarity polarity;
  int16_t target_centi_c;
  uint16_t kp_ma_per_c, ki_ma_per_c_s, kd_ma_s_per_c;
  bool limits_unlocked;
  bool core0_stall_disabled; /* Stored separately from the 16 legacy check bits. */
  pd_setup_limits limits;
  pd_runtime_limits runtime;
} pd_settings;
void pd_defaults(pd_settings *settings);
bool pd_valid(const pd_settings *settings);
bool pd_settings_valid(const pd_settings *settings);
bool pd_defaults_band(const pd_settings *settings);
bool pd_electrical_in_band(uint16_t mv, uint16_t ma);
bool pd_gains_in_band(uint16_t kp, uint16_t ki, uint16_t kd);
static inline bool pd_check_enabled(const pd_settings *settings, pd_check check) {
  if (check == PD_CHECK_CORE0_STALL) return !settings->core0_stall_disabled;
  return (settings->runtime.checks & PD_CHECK_BIT(check)) != 0;
}
uint16_t pd_temp_drive_floor(const pd_settings *settings);
int16_t pd_clamp_target(const pd_setup_limits *limits, int16_t target);
bool pd_set(pd_settings *settings, uint16_t voltage_mv, uint16_t current_ma);
uint16_t pd_reference_code(uint16_t voltage_mv);
uint16_t pd_reference_mv(uint16_t code);
uint32_t pd_tec_budget_uw(const pd_settings *settings, pd_offer input);
uint16_t pd_input_current_limit(const pd_settings *settings, uint32_t budget_uw, uint16_t output_mv);
pd_drive pd_budget_drive(const pd_settings *settings, uint32_t budget_uw, pd_drive ceilings, uint32_t load_mohm);
uint8_t pd_current_code(uint16_t current_ma);
#endif
