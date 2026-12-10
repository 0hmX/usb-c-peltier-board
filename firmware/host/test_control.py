import unittest
import json
from control import configure_commands, gains_command, mill_units, parse_status, target_command

class HostControlTests(unittest.TestCase):
    def test_decimal_exactness_and_command_order(self):
        self.assertEqual(mill_units("5.50"), 5500)
        self.assertEqual(configure_commands(mill_units("12"), mill_units("5.5")),
                         ["STOP", "SET 12000 5500", "SAVE", "STATUS"])
        self.assertEqual(configure_commands(15000, 4800, True)[-2:], ["RUN", "STATUS"])
        self.assertEqual(configure_commands(15000, 6000), ["STOP", "SET 15000 6000", "SAVE", "STATUS"])

    def test_invalid_profile_never_produces_commands(self):
        for mv, ma in ((2000, 500), (12001, 5500), (12000, 5510), (15000, 6050), (12000, 0)):
            with self.subTest(mv=mv, ma=ma), self.assertRaises(ValueError):
                configure_commands(mv, ma)
        for value in ("NaN", "Infinity", "1.0001", "bad"):
            with self.subTest(value=value), self.assertRaises(Exception):
                mill_units(value)

    def test_temperature_commands(self):
        self.assertEqual(configure_commands(12000, 5500, True, mode="temp", target="-5.25", gains=(300, 5)),
                         ["STOP", "SET 12000 5500", "MODE TEMP", "TARGET -5.25", "GAINS 300 5",
                          "SAVE", "RUN", "STATUS"])
        self.assertEqual(target_command("20"), "TARGET 20.00")
        self.assertEqual(target_command("50"), "TARGET 50.00")
        for value in ("-55.01", "50.01", "20.001", "Infinity", "NaN", "bad"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                target_command(value)
        with self.assertRaises(ValueError):
            gains_command(300, 0)

    def test_subambient_permission_is_saved_before_run(self):
        self.assertEqual(configure_commands(12000, 5500, True, allow_subambient="on")[-4:],
                         ["ALLOW-SUBAMBIENT ON", "SAVE", "RUN", "STATUS"])
        self.assertEqual(configure_commands(12000, 5500, allow_subambient="off")[-3:],
                         ["ALLOW-SUBAMBIENT OFF", "SAVE", "STATUS"])
        with self.assertRaises(ValueError):
            configure_commands(12000, 5500, allow_subambient=True)

    def test_probe_status_validity_and_age(self):
        status = {"set_mv": 12000, "limit_ma": 5500, "input_mv": 20000, "saved": 1, "boot_ready": 1, "fault": "NONE",
                  "hot_c": 25.0625, "hot_valid": 1, "hot_age_ms": 75, "hot_status": "CONVERTING",
                  "cold_c": None, "cold_valid": 0, "cold_age_ms": None, "cold_status": "MISSING"}
        self.assertEqual(parse_status(json.dumps(status)), status)
        for fault in ("OVERTEMP", "HOT_SENSOR", "COLD_SENSOR", "RESET_OR_PROTECTION",
                      "COLD_OVERTEMP", "POLARITY_OR_PROBE_SWAP", "PROBE_DETACHED", "FAN_FAULT",
                      "STOP", "INTERLOCK_OPEN", "COLD_FLOOR", "TEC_PATH_SENSE", "DRIVER_EN_SENSE",
                      "OUTPUT_LOST", "OUTPUT_PRESENT", "INTERLOCK_SELFTEST", "INPUT_EFUSE"):
            with self.subTest(fault=fault):
                self.assertEqual(parse_status(json.dumps(status | {"fault": fault}))["fault"], fault)
        status.update(cold_c=-10.125, cold_valid=1, cold_age_ms=0, cold_status="OK", fan_ready=1, stopped=0, commissioning=1, allow_subambient=1)
        self.assertEqual(parse_status(json.dumps(status))["cold_c"], -10.125)
        for changes in ({"cold_c": 126}, {"cold_c": float("nan")}, {"cold_c": "85"},
                        {"cold_valid": 0}, {"hot_age_ms": -1}, {"cold_age_ms": None},
                        {"cold_status": "unknown"}, {"fault": []}, {"fault": "unknown"},
                        {"fan_ready": 2}, {"stopped": "0"}, {"commissioning": 2}, {"allow_subambient": "1"}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | changes))
        with self.assertRaises(ValueError):
            parse_status('{"set_mv":12000}')
        status.update(mode="TEMP", active=1, target_c=-5.25, kp=300, ki=5, drive_ma=500, demand_ma=250, duty_pct=50)
        self.assertEqual(parse_status(json.dumps(status)), status)
        for changes in ({"mode": "PID"}, {"target_c": 126}, {"kp": []}, {"ki": 0}, {"duty_pct": 101}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | changes))

if __name__ == "__main__":
    unittest.main()
