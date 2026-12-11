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
static bool temperature(const char **p, int16_t *value) {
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
  if (centi < PD_PROBE_MIN_CC || centi > PD_PROBE_MAX_CC) return false;
  *value = (int16_t)centi;
  return true;
}
/* Match a complete token and leave the pointer at the next argument. */
static bool word(const char **line, const char *name) {
  size_t length = strlen(name);
  if (strncmp(*line, name, length) != 0 ||
      ((*line)[length] && !delimiter((*line)[length]))) return false;
  *line += length;
  spaces(line);
  return true;
}

static bool parse_check(const char **line, pd_command *command) {
  for (unsigned i = 0; i < PD_CHECK_COUNT; ++i) {
    const char *name = pd_check_names[i];
    if (!name) continue;
    const char *token = *line;
    while (*name && *token == (*name >= 'a' && *name <= 'z' ? *name - 'a' + 'A' : *name)) {
      ++token;
      ++name;
    }
    if (*name || !delimiter(*token)) continue;
    spaces(&token);
    command->limit = LIMIT_CHECK;
    command->check = (pd_check)i;
    command->enabled = word(&token, "ON");
    if (!command->enabled && !word(&token, "OFF")) return false;
    *line = token;
    return true;
  }
  return false;
}

static bool parse_limits(const char **line, pd_command *command) {
  if (word(line, "CHECK")) return parse_check(line, command);
  const struct { const char *name; pd_limit_kind kind; unsigned count; } groups[] = {
    {"HOT", LIMIT_HOT, 1}, {"COLD", LIMIT_COLD, 1}, {"TEMP", LIMIT_TEMP, 2},
    {"FAN", LIMIT_FAN, 2}, {"BUDGET", LIMIT_BUDGET, 2}, {"PD", LIMIT_PD, 2},
    {"CONTROL", LIMIT_CONTROL, 2}, {"PROBES", LIMIT_PROBES, 2},
  };
  for (unsigned i = 0; i < sizeof groups / sizeof groups[0]; ++i) {
    if (!word(line, groups[i].name)) continue;
    command->limit = groups[i].kind;
    if (command->limit == LIMIT_FAN) {
      if (word(line, "ANY")) { command->fan_mode = PD_FAN_ANY; return true; }
      if (word(line, "OFF")) { command->fan_mode = PD_FAN_OFF; return true; }
      if (!word(line, "REQUIRED")) return false;
      command->fan_mode = PD_FAN_REQUIRED;
    }
    for (unsigned arg = 0; arg < groups[i].count; ++arg) {
      if (arg && !delimiter(**line)) return false;
      if (command->limit == LIMIT_HOT || command->limit == LIMIT_COLD || command->limit == LIMIT_TEMP) {
        if (!temperature(line, &command->temperatures[arg])) return false;
      } else if (!integer(line, &command->values[arg])) return false;
    }
    if (command->limit == LIMIT_PD) {
      spaces(line);
      command->enabled = **line != 0;
      if (command->enabled && !integer(line, &command->values[2])) return false;
    }
    return true;
  }
  return false;
}

bool pd_parse_command(const char *line, pd_command *command) {
  spaces(&line);
  *command = (pd_command){0};
  const struct { const char *name; pd_command_kind kind; } names[] = {
    {"RUN",CMD_RUN},{"START",CMD_RUN},{"STOP",CMD_STOP},{"STATUS",CMD_STATUS},{"BOOT",CMD_BOOT},
    {"SAVE",CMD_SAVE},{"HELP",CMD_HELP}
  };
  for (unsigned i = 0; i < sizeof names / sizeof names[0]; ++i) {
    if (!word(&line, names[i].name)) continue;
    command->kind = names[i].kind;
    return !*line;
  }
  if (word(&line, "SET")) {
    if (!integer(&line, &command->voltage_mv) || !delimiter(*line) ||
        !integer(&line, &command->current_ma)) return false;
    command->kind = CMD_SET;
  } else if (word(&line, "MODE")) {
    if (word(&line, "FIXED")) command->mode = PD_MODE_FIXED;
    else if (word(&line, "TEMP")) command->mode = PD_MODE_TEMP;
    else return false;
    command->kind = CMD_MODE;
  } else if (word(&line, "TARGET")) {
    if (!temperature(&line, &command->target_centi_c)) return false;
    command->kind = CMD_TARGET;
  } else if (word(&line, "GAINS")) {
    if (!integer(&line, &command->kp_ma_per_c) || !delimiter(*line) ||
        !integer(&line, &command->ki_ma_per_c_s)) return false;
    if (*line && !delimiter(*line)) return false;
    spaces(&line);
    command->enabled = *line != 0;
    if (command->enabled && !integer(&line, &command->kd_ma_s_per_c)) return false;
    command->kind = CMD_GAINS;
  } else if (word(&line, "POLARITY")) {
    if (word(&line, "COOL")) command->polarity = PD_POLARITY_COOL;
    else if (word(&line, "HEAT")) command->polarity = PD_POLARITY_HEAT;
    else return false;
    command->kind = CMD_POLARITY;
  } else if (word(&line, "LIMITS")) {
    if (!parse_limits(&line, command)) return false;
    command->kind = CMD_LIMITS;
  } else if (word(&line, "UNLOCK")) {
    if (!word(&line, "LIMITS")) return false;
    command->kind = CMD_UNLOCK_LIMITS;
  } else if (word(&line, "LOCK")) {
    if (!word(&line, "LIMITS")) return false;
    command->kind = CMD_LOCK_LIMITS;
  } else return false;
  spaces(&line);
  return !*line;
}
