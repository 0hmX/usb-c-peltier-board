#include "command.h"
#include <string.h>

static void spaces(const char **p) { while (**p == ' ' || **p == '\t') ++*p; }
static bool delimiter(char ch) { return ch == ' ' || ch == '\t'; }
static bool integer(const char **p, uint16_t *value) {
  spaces(p);
  if (**p < '0' || **p > '9') return false;
  uint32_t number = 0;
  do {
    number = number * 10u + (unsigned)(*(*p)++ - '0');
    if (number > 65535u) return false;
  } while (**p >= '0' && **p <= '9');
  *value = (uint16_t)number;
  return true;
}
static bool target(const char **p, int16_t *value) {
  spaces(p);
  bool negative = **p == '-';
  if (negative || **p == '+') ++*p;
  if (**p < '0' || **p > '9') return false;
  uint16_t whole, fraction = 0;
  if (!integer(p, &whole)) return false;
  if (**p == '.') {
    ++*p;
    if (**p < '0' || **p > '9') return false;
    fraction = (uint16_t)(*(*p)++ - '0') * 10u;
    if (**p >= '0' && **p <= '9') fraction += (uint16_t)(*(*p)++ - '0');
  }
  int32_t centi = (int32_t)whole * 100 + fraction;
  if (negative) centi = -centi;
  if (centi < PD_TARGET_INPUT_MIN_CC || centi > PD_TARGET_MAX_CC) return false;
  *value = (int16_t)centi;
  return true;
}
bool pd_parse_command(const char *line, pd_command *command) {
  spaces(&line);
  *command = (pd_command){0};
  const struct { const char *name; pd_command_kind kind; } names[] = {
    {"RUN",CMD_RUN},{"START",CMD_RUN},{"STOP",CMD_STOP},{"STATUS",CMD_STATUS},{"BOOT",CMD_BOOT},
    {"SAVE",CMD_SAVE},{"CLEAR",CMD_CLEAR},{"HELP",CMD_HELP}
  };
  for (unsigned i = 0; i < sizeof names / sizeof names[0]; ++i) {
    size_t n = strlen(names[i].name);
    if (strncmp(line, names[i].name, n) != 0) continue;
    const char *tail = line + n; spaces(&tail);
    if (*tail) return false;
    command->kind = names[i].kind;
    return true;
  }
  if (strncmp(line, "SET", 3) == 0 && delimiter(line[3])) {
    line += 3;
    pd_settings settings;
    if (!integer(&line, &command->voltage_mv) || !delimiter(*line) ||
        !integer(&line, &command->current_ma) ||
        !pd_set(&settings, command->voltage_mv, command->current_ma)) return false;
    command->kind = CMD_SET;
  } else if (strncmp(line, "MODE", 4) == 0 && delimiter(line[4])) {
    line += 4;
    spaces(&line);
    if (strncmp(line, "FIXED", 5) == 0) { command->mode = PD_MODE_FIXED; line += 5; }
    else if (strncmp(line, "TEMP", 4) == 0) { command->mode = PD_MODE_TEMP; line += 4; }
    else return false;
    command->kind = CMD_MODE;
  } else if (strncmp(line, "TARGET", 6) == 0 && delimiter(line[6])) {
    line += 6;
    if (!target(&line, &command->target_centi_c)) return false;
    command->kind = CMD_TARGET;
  } else if (strncmp(line, "GAINS", 5) == 0 && delimiter(line[5])) {
    line += 5;
    if (!integer(&line, &command->kp_ma_per_c) || !delimiter(*line) ||
        !integer(&line, &command->ki_ma_per_c_s) || command->kp_ma_per_c > PD_MAX_KP ||
        command->ki_ma_per_c_s == 0 || command->ki_ma_per_c_s > PD_MAX_KI) return false;
    command->kind = CMD_GAINS;
  } else if (strncmp(line, "ALLOW-SUBAMBIENT", 16) == 0 && delimiter(line[16])) {
    line += 16;
    spaces(&line);
    if (strncmp(line, "ON", 2) == 0) { command->allow_subambient = true; line += 2; }
    else if (strncmp(line, "OFF", 3) == 0) line += 3;
    else return false;
    command->kind = CMD_ALLOW_SUBAMBIENT;
  } else return false;
  spaces(&line);
  return !*line;
}
