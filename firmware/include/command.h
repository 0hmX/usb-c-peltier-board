#ifndef GENERAL_PD_COMMAND_H
#define GENERAL_PD_COMMAND_H
#include "policy.h"
typedef enum {
  CMD_INVALID, CMD_SET, CMD_RUN, CMD_STOP, CMD_STATUS, CMD_BOOT, CMD_SAVE, CMD_CLEAR, CMD_HELP,
  CMD_MODE, CMD_TARGET, CMD_GAINS, CMD_ALLOW_SUBAMBIENT, CMD_LIMITS, CMD_UNLOCK_LIMITS, CMD_LOCK_LIMITS
} pd_command_kind;
typedef enum {
  LIMIT_HOT, LIMIT_COLD, LIMIT_TEMP, LIMIT_FAN, LIMIT_PILOT, LIMIT_RESPONSE, LIMIT_DETACH, LIMIT_BUDGET, LIMIT_PD,
  LIMIT_PILOT_START, LIMIT_CONTROL, LIMIT_PROBES, LIMIT_CHECK
} pd_limit_kind;
typedef struct {
  pd_command_kind kind;
  uint16_t voltage_mv, current_ma, kp_ma_per_c, ki_ma_per_c_s;
  int16_t target_centi_c;
  pd_mode mode;
  bool enabled;
  pd_limit_kind limit;
  pd_fan_mode fan_mode;
  pd_check check;
  int16_t temperatures[2];
  uint16_t values[7];
} pd_command;
bool pd_parse_command(const char *line, pd_command *command);
#endif
