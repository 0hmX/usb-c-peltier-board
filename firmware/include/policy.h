#ifndef GENERAL_PD_POLICY_H
#define GENERAL_PD_POLICY_H
#include <stdbool.h>
#include <stdint.h>
#define PD_MIN_MV 2100u
#define PD_MIN_REF_MV 802u /* First DAC step at or above 0.8 V, rounded up to mV. */
#define PD_MAX_MV 15000u
#define PD_MIN_MA 500u
#define PD_MAX_MA 6000u
#define PD_DEFAULT_MV 12000u
#define PD_DEFAULT_MA 3000u
#define PD_PROBE_MIN_CC (-5500)
#define PD_LIMIT_MAX_CC 8500
#define PD_HOT_DEFAULT_CC 5500
#define PD_COLD_DEFAULT_CC 5000
#define PD_FLOOR_DEFAULT_CC 1000
#define PD_MAX_KP 2000u
#define PD_MAX_KI 200u
#define TPS_ADDRESS 0x75u
#define TPS_IOUT_LIMIT 0x02u
#define TPS_MODE_REG 0x06u
#define TPS_MODE_OFF 0x30u
#define TPS_MODE_ON 0xB0u
#define TPS_INTERNAL_FB 0x02u
#define TPS_CDC_FAULTS 0xA0u /* 1 enables SC/OVP indication; OCP is normal CC. */
#define TPS_FATAL_STATUS 0xA0u

typedef enum { PD_MODE_FIXED, PD_MODE_TEMP } pd_mode;
typedef enum { PD_FAN_REQUIRED, PD_FAN_ANY, PD_FAN_OFF } pd_fan_mode;
typedef struct { uint16_t mv, ma; } pd_drive;
/* Fixed-width fields are also used in the v4 flash record. Temperature
 * limits are centi-degrees, and response deltas are DS18B20 steps (1/16 C). */
typedef struct {
  int16_t hot_cutoff_cc, cold_floor_cc, cold_cutoff_cc, temp_min_cc, temp_max_cc;
  uint16_t fan_mode, fan_min_rpm, fan_max_rpm;
  uint16_t pilot_ma, pilot_mw;
  uint16_t rise_hot, rise_gap, rise_low_hot, rise_low_gap, response_j, timeout_s, warm_timeout_s;
  uint16_t detach_hot, detach_gap, flat_gap, flat_motion, step_hot, step_initial_hot, step_cold;
} pd_setup_limits;
typedef struct {
  uint16_t voltage_mv, current_ma;
  pd_mode mode;
  int16_t target_centi_c;
  uint16_t kp_ma_per_c, ki_ma_per_c_s;
  bool limits_unlocked;
  pd_setup_limits limits;
} pd_settings;
void pd_defaults(pd_settings *settings);
bool pd_valid(const pd_settings *settings);
bool pd_setup_limits_valid(const pd_setup_limits *limits);
bool pd_setup_limits_safe(const pd_setup_limits *limits);
int16_t pd_clamp_target(const pd_setup_limits *limits, int16_t target);
bool pd_set(pd_settings *settings, uint16_t voltage_mv, uint16_t current_ma);
uint16_t pd_reference_code(uint16_t voltage_mv);
uint16_t pd_reference_mv(uint16_t code);
uint16_t pd_input_current_limit(uint16_t input_mv, uint16_t output_mv);
pd_drive pd_budget_drive(uint16_t input_mv, pd_drive ceilings, uint16_t load_mohm);
uint8_t pd_current_code(uint16_t current_ma);
#endif
