#include <assert.h>
#include <stdio.h>
#include "thermal_control.h"

static void hysteresis(void) {
  pd_settings settings;
  pd_defaults(&settings);
  settings.kp_ma_per_c = 160;
  settings.ki_ma_per_c_s = settings.kd_ma_s_per_c = 0;

  const int16_t target = 20 * 16;
  const struct { int16_t error; float demand; } cases[] = {
    {6, 0}, {10, 100}, {6, 60}, {4, 0}, {-6, 0}, {-10, -100}, {-6, -60}, {-4, 0},
  };
  pd_thermal_control control;
  pd_thermal_reset(&control, 0);
  for (unsigned i = 0; i < sizeof cases / sizeof cases[0]; ++i) {
    pd_thermal_step(&control, &settings, 1000, target + cases[i].error, (i + 1u) * 1000u);
    assert(control.demand_ma == cases[i].demand);
  }
}

static void filtered_derivative(void) {
  pd_settings settings;
  pd_defaults(&settings);
  settings.kp_ma_per_c = settings.ki_ma_per_c_s = 0;
  settings.kd_ma_s_per_c = 200;
  pd_thermal_control control;
  pd_thermal_reset(&control, 0);
  pd_thermal_step(&control, &settings, 1000, 20 * 16, 1000);
  settings.target_centi_c = 2500;
  pd_thermal_step(&control, &settings, 1000, 20 * 16, 2000);
  assert(control.demand_ma == 0); /* Setpoint alone leaves the derivative unchanged. */
  pd_thermal_step(&control, &settings, 1000, 19 * 16, 3000);
  assert(control.demand_ma == -100);
  pd_thermal_step(&control, &settings, 1000, 19 * 16, 4000);
  assert(control.demand_ma == -50);
  pd_thermal_step(&control, &settings, 1000, 19 * 16, 5000);
  assert(control.demand_ma == 0);
}

int main(void) {
  hysteresis();
  filtered_derivative();
  puts("Thermal control tests passed: bipolar hysteresis and filtered derivative.");
  return 0;
}
