#ifndef GENERAL_PD_THERMAL_CONTROL_H
#define GENERAL_PD_THERMAL_CONTROL_H
#include "policy.h"

typedef struct {
  float integral_ma, demand_ma, pulse_credit;
  uint32_t updated_at, switched_at;
  uint16_t drive_ma;
} pd_thermal_control;

void pd_thermal_reset(pd_thermal_control *control, uint32_t now);
/* Step on a new valid COLD sample using validated settings. Returns zero when
 * OE should be off, otherwise a current limit in 50 mA steps. */
uint16_t pd_thermal_step(pd_thermal_control *control, const pd_settings *settings,
                         int16_t cold_sixteenths_c, uint32_t now);
#endif
