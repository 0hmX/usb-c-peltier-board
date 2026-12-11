#include "pd_user.h"
#include "pico/stdlib.h"

void user_loop(void) {
  static uint32_t next_step_ms;
  uint32_t now = (uint32_t)to_ms_since_boot(get_absolute_time());
  if ((int32_t)(now - next_step_ms) < 0) return;
  next_step_ms = now + 10000;

  pd_user_status status;
  if (!pd_user_read_status(&status) || !status.active || !status.temp_mode || status.target_centi_c <= 2000) return;
  int16_t next_target = status.target_centi_c > 2050 ? status.target_centi_c - 50 : 2000;
  pd_user_target(next_target);
}
