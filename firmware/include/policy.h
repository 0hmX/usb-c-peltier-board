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
#ifndef PD_HOT_LIMIT_SIXTEENTHS_C
#define PD_HOT_LIMIT_SIXTEENTHS_C (55 * 16)
#endif
#if PD_HOT_LIMIT_SIXTEENTHS_C < 45 * 16 || PD_HOT_LIMIT_SIXTEENTHS_C > 55 * 16
#error "HOT limit must be between 45 and 55 C"
#endif
#define PD_COLD_LIMIT_SIXTEENTHS_C (50 * 16)
#define PD_TARGET_INPUT_MIN_CC (-5500) /* Legacy command and v2 record range. */
#define PD_TARGET_MIN_CC 1000
#define PD_COLD_FLOOR_SIXTEENTHS_C (PD_TARGET_MIN_CC * 16 / 100)
#define PD_TARGET_MAX_CC (PD_COLD_LIMIT_SIXTEENTHS_C * 100 / 16)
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
typedef struct { uint16_t mv, ma; } pd_drive;
typedef struct {
  uint16_t voltage_mv, current_ma;
  pd_mode mode;
  int16_t target_centi_c;
  uint16_t kp_ma_per_c, ki_ma_per_c_s;
  bool allow_subambient;
} pd_settings;
void pd_defaults(pd_settings *settings);
bool pd_valid(const pd_settings *settings);
bool pd_set(pd_settings *settings, uint16_t voltage_mv, uint16_t current_ma);
uint16_t pd_reference_code(uint16_t voltage_mv);
uint16_t pd_reference_mv(uint16_t code);
uint16_t pd_input_current_limit(uint16_t input_mv, uint16_t output_mv);
pd_drive pd_budget_drive(uint16_t input_mv, pd_drive ceilings, uint16_t load_mohm);
uint8_t pd_current_code(uint16_t current_ma);
#endif
