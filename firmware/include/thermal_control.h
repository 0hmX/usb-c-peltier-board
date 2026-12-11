#ifndef GENERAL_PD_THERMAL_CONTROL_H
#define GENERAL_PD_THERMAL_CONTROL_H
#include "policy.h"

typedef struct {
  float integral_ma, demand_ma, previous_c, rate_c_per_s;
  bool has_sample;
  uint32_t updated_at;
} pd_thermal_control;

void pd_thermal_reset(pd_thermal_control *control, uint32_t now);
/* Step on a new valid COLD sample using the available current ceiling. Positive cools, negative heats. */
void pd_thermal_step(pd_thermal_control *control, const pd_settings *settings,
                     uint16_t ceiling_ma, int16_t cold_sixteenths_c, uint32_t now);
#endif
