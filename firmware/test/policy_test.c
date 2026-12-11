#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "policy.h"
#include "command.h"
int main(void) {
  pd_settings s;
  pd_defaults(&s);
  assert(pd_valid(&s) && s.voltage_mv == 12000 && s.current_ma == 3000);
  assert(pd_reference_mv(pd_reference_code(PD_MIN_REF_MV)) == 802);
  assert(pd_reference_code(12000) == 1518 && pd_reference_code(15000) == 1918);
  assert(pd_current_code(5500) == 0xEE && pd_current_code(500) == 0x8A);
  assert((TPS_MODE_OFF & 0x80) == 0 && (TPS_MODE_ON & 0x80) != 0);
  assert((TPS_FATAL_STATUS & 0x40) == 0);
  for (unsigned mv = PD_MIN_MV; mv <= PD_MAX_MV; mv += 100) {
    for (unsigned ma = PD_MIN_MA; ma <= PD_MAX_MA; ma += 50) {
      assert(pd_set(&s, (uint16_t)mv, (uint16_t)ma));
      assert(pd_valid(&s));
      unsigned code = pd_reference_code(s.voltage_mv);
      assert(code <= 2047 && code * 5645 + 450000 <= mv * 752);
      assert((code + 1) * 5645 + 450000 > mv * 752);
    }
  }
  pd_settings before = s;
  assert(!pd_set(&s, 15000, 6050) && memcmp(&s, &before, sizeof s) == 0);
  const pd_drive full = {15000, 6000};
  uint32_t budget = pd_tec_budget_uw(&s, (pd_offer){20000, 5000});
  assert(pd_budget_drive(&s, budget, full, 0).ma == 3900);
  assert(pd_budget_drive(&s, budget, full, 1600).ma == 5900);
  assert(pd_budget_drive(&s, budget, full, 30000).ma == 3900);
  for (unsigned input = 18000; input <= 22000; input += 100) {
    for (unsigned mohms = 0; mohms <= 30000; mohms += 100) {
      budget = pd_tec_budget_uw(&s, (pd_offer){(uint16_t)input, 5000});
      pd_drive drive = pd_budget_drive(&s, budget, full, mohms);
      assert(drive.mv <= full.mv && drive.ma <= full.ma && drive.ma % 50u == 0);
      assert(drive.mv * (uint32_t)drive.ma <= budget);
    }
  }
  s.limits_unlocked = true;
  assert(pd_set(&s, UINT16_MAX, UINT16_MAX) && s.voltage_mv == 15965 && s.current_ma == 6350);
  assert(pd_reference_code(s.voltage_mv) == 2047 && pd_current_code(s.current_ma) == 0xFF);
  assert(pd_set(&s, 0, 0) && s.voltage_mv == 802 && s.current_ma == 0);
  assert(pd_reference_code(0) == 27 && pd_current_code(0) == 0x80);
  assert(pd_set(&s, 900, 149) && s.voltage_mv == 900 && s.current_ma == 100);
  s.runtime.reserve_mw = 10000;
  s.runtime.margin_pct = 50;
  assert(pd_input_current_limit(&s, pd_tec_budget_uw(&s, (pd_offer){20000, 5000}), 15000) == 1750);
  s.runtime.checks &= ~PD_CHECK_BIT(PD_CHECK_BUDGET);
  assert(pd_budget_drive(&s, 0, full, 0).ma == full.ma);
  pd_command c;
  assert(pd_parse_command("SET 12000 5500", &c) && c.kind == CMD_SET && c.voltage_mv == 12000 && c.current_ma == 5500);
  assert(pd_parse_command(" \tSET\t15000 4800  ", &c));
  assert(pd_parse_command("RUN", &c) && c.kind == CMD_RUN);
  assert(pd_parse_command("START", &c) && c.kind == CMD_RUN);
  assert(pd_parse_command("STOP", &c) && c.kind == CMD_STOP);
  assert(pd_parse_command("STATUS", &c) && c.kind == CMD_STATUS);
  assert(pd_parse_command("BOOT", &c) && c.kind == CMD_BOOT);
  assert(pd_parse_command("MODE TEMP", &c) && c.kind == CMD_MODE && c.mode == PD_MODE_TEMP);
  assert(pd_parse_command("MODE \tFIXED ", &c) && c.kind == CMD_MODE && c.mode == PD_MODE_FIXED);
  assert(pd_parse_command("TARGET -55.0", &c) && c.kind == CMD_TARGET && c.target_centi_c == -5500);
  assert(pd_parse_command("TARGET +50", &c) && c.target_centi_c == 5000);
  assert(pd_parse_command(" GAINS\t375 7 ", &c) && c.kind == CMD_GAINS && c.kp_ma_per_c == 375 && c.ki_ma_per_c_s == 7);
  assert(pd_parse_command("POLARITY COOL", &c) && c.kind == CMD_POLARITY && c.polarity == PD_POLARITY_COOL);
  assert(pd_parse_command("POLARITY HEAT", &c) && c.kind == CMD_POLARITY && c.polarity == PD_POLARITY_HEAT);
  assert(pd_parse_command("GAINS 375 7 150", &c) && c.enabled && c.kd_ma_s_per_c == 150);
  assert(pd_parse_command("GAINS 375 7 ", &c) && !c.enabled);
  assert(pd_parse_command("UNLOCK \tLIMITS ", &c) && c.kind == CMD_UNLOCK_LIMITS);
  assert(pd_parse_command("LOCK LIMITS", &c) && c.kind == CMD_LOCK_LIMITS);
  assert(pd_parse_command("LIMITS COLD 52.75", &c) && c.limit == LIMIT_COLD && c.temperatures[0] == 5275);
  assert(pd_parse_command("LIMITS FAN REQUIRED 600 4400", &c) && c.fan_mode == PD_FAN_REQUIRED &&
         c.values[0] == 600 && c.values[1] == 4400);
  assert(pd_parse_command("LIMITS FAN ANY", &c) && c.fan_mode == PD_FAN_ANY);
  assert(pd_parse_command("LIMITS FAN OFF", &c) && c.fan_mode == PD_FAN_OFF);
  assert(pd_parse_command("SET 15965 6350", &c) && c.voltage_mv == 15965 && c.current_ma == 6350);
  assert(pd_parse_command("GAINS 65535 0", &c) && c.kp_ma_per_c == 65535 && c.ki_ma_per_c_s == 0);
  assert(pd_parse_command("LIMITS CHECK FAN-VOLTAGE OFF", &c) && c.check == PD_CHECK_FAN_VOLTAGE && !c.enabled);
  assert(pd_parse_command("LIMITS PD 9000 17000 0", &c) && c.enabled && c.values[2] == 0);
  assert(pd_parse_command("LIMITS PD 9000 17000", &c) && !c.enabled);
  const char *invalid[] = {"LIMITS CHECK BUDGET ON OFF", "LIMITS CHECK BUDGETISH OFF",
    "SET -12000 5500","SET +12000 5500","SET 999999999999999999999 5500","SET 12000 65536",
    "SET 12000","SET 12000 5500 RUN","SET 12.0 5.5","RUNNOW","STOP 1","", "SET12000 5500",
    "TARGET - 20", "TARGET 20.", "TARGET .25", "TARGET 20.001", "TARGET -55.01",
    "TARGET 125.01", "TARGET 20 25", "TARGET NAN", "MODE", "MODE PID", "MODE TEMP 1",
    "GAINS 300.5 5",
    "ALLOW-SUBAMBIENT ON", "POLARITY OFF", "POLARITY HEATING", "LIMITS COLD 10 50",
    "UNLOCK LIMITS NOW", "LOCK LIMIT", "LIMITSHOT 55", "LIMITS HOT 55.001", "LIMITS COLD 10-15",
    "LIMITS FAN OFF 600 4400", "LIMITS FAN REQUIRED 600", "LIMITS FAN REQUIRED600 4400",
    "LIMITS RESPONSE 12 16 2 8 10 45 75", "LIMITS CHECK INTERLOCK-TEST OFF", "CLEAR"};
  for (unsigned i = 0; i < sizeof invalid / sizeof invalid[0]; ++i) assert(!pd_parse_command(invalid[i], &c));
  puts("Policy and command tests passed: bounds, quantization, atomic SET, malformed inputs.");
  return 0;
}
