#ifndef GENERAL_PD_USER_H
#define GENERAL_PD_USER_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
  uint16_t set_mv, limit_ma, measured_mv, measured_ma, input_mv;
  int16_t target_centi_c, hot_sixteenths_c, cold_sixteenths_c;
  bool active, running, temp_mode, pd_ready, fan_ready, hot_valid, cold_valid;
  const char *fault; /* Static string, same codes as USB STATUS. */
} pd_user_status;

/* Override either hook in a C source file linked into the firmware. */
void user_setup(void);
void user_loop(void);

/* Call from the core0 hooks. Calls wait for the supervisor's decision.
 * SET and mode changes require a stopped session. TARGET uses centi-degrees
 * Celsius and clamps to the active bounds. Read status for the applied value. */
bool pd_user_set(uint16_t mv, uint16_t ma);
bool pd_user_temp_mode(bool enabled);
bool pd_user_target(int16_t centi_c);
bool pd_user_start(void);
bool pd_user_stop(void);
bool pd_user_read_status(pd_user_status *status);

#endif
