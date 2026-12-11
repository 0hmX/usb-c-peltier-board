import unittest
from unittest.mock import Mock, patch
from types import SimpleNamespace
import json
from control import CHECK_NAMES, configure_commands, exchange, gains_command, limit_command, main, mill_units, parse_status, polarity_command, target_command

class HostControlTests(unittest.TestCase):
    def test_decimal_exactness_and_command_order(self):
        self.assertEqual(mill_units("5.50"), 5500)
        self.assertEqual(configure_commands(mill_units("12"), mill_units("5.5")),
                         ["STOP", "SET 12000 5500", "SAVE", "STATUS"])
        self.assertEqual(configure_commands(15000, 4800, True)[-2:], ["RUN", "STATUS"])
        self.assertEqual(configure_commands(15000, 6000), ["STOP", "SET 15000 6000", "SAVE", "STATUS"])

    def test_unlocked_configuration_stops_unlocks_and_saves(self):
        self.assertEqual(configure_commands(16000, 6500, gains=(4000, 0), unlock_limits=True),
                         ["STOP", "UNLOCK LIMITS", "SET 16000 6500", "GAINS 4000 0", "SAVE", "STATUS"])
        self.assertEqual(configure_commands(0, 0, unlock_limits=True)[2], "SET 0 0")
        with self.assertRaises(ValueError):
            configure_commands(65536, 0, unlock_limits=True)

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
        self.assertEqual(target_command("125"), "TARGET 125.00")
        for value in ("-55.01", "125.01", "20.001", "Infinity", "NaN", "bad"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                target_command(value)
        with self.assertRaises(ValueError):
            gains_command(300, 0)

    def test_polarity_and_pid_are_saved_before_run(self):
        self.assertEqual(configure_commands(12000, 5500, True, polarity="heat", gains=(300, 5, 100))[-5:],
                         ["POLARITY HEAT", "GAINS 300 5 100", "SAVE", "RUN", "STATUS"])
        self.assertEqual(polarity_command("cool"), "POLARITY COOL")
        with self.assertRaises(ValueError):
            polarity_command("off")
        for gains in ((300,), (300, 5, 2001), (300, 5, 100, 4)):
            with self.subTest(gains=gains), self.assertRaises(ValueError):
                gains_command(*gains)

    def test_setup_limit_commands(self):
        cases = (
            ("hot", ["72.5"], "LIMITS HOT 72.50"),
            ("cold", ["47"], "LIMITS COLD 47.00"),
            ("temp", ["-5", "60"], "LIMITS TEMP -5.00 60.00"),
            ("fan", ["required", "400", "10000"], "LIMITS FAN REQUIRED 400 10000"),
            ("fan", ["any"], "LIMITS FAN ANY"),
            ("fan", ["off"], "LIMITS FAN OFF"),
            ("check", ["core0-stall", "off"], "LIMITS CHECK CORE0-STALL OFF"),
            ("check", ["fan-voltage", "off"], "LIMITS CHECK FAN-VOLTAGE OFF"),
            ("budget", ["10", "4000"], "LIMITS BUDGET 10 4000"),
            ("pd", ["9000", "17000"], "LIMITS PD 9000 17000"),
            ("pd", ["9000", "17000", "0"], "LIMITS PD 9000 17000 0"),
            ("probes", ["5000", "4"], "LIMITS PROBES 5000 4"),
        )
        for group, values, expected in cases:
            with self.subTest(group=group, values=values):
                self.assertEqual(limit_command(group, values), expected)
        for group, values in (("hot", ["126"]), ("cold", ["-55.001"]),
                              ("fan", ["any", "500"]), ("fan", ["required", "0", "600"]),
                              ("check", ["unknown", "off"]), ("budget", ["101", "2000"]), ("check", ["interlock-test", "off"])):
            with self.subTest(group=group, values=values), self.assertRaises(ValueError):
                limit_command(group, values)

    def test_probe_status_validity_and_age(self):
        status = {"set_mv": 12000, "limit_ma": 5500, "input_mv": 20000, "saved": 1, "boot_ready": 1, "fault": "NONE",
                  "hot_c": 25.0625, "hot_valid": 1, "hot_age_ms": 75, "hot_status": "CONVERTING",
                  "cold_c": None, "cold_valid": 0, "cold_age_ms": None, "cold_status": "MISSING"}
        self.assertEqual(parse_status(json.dumps(status)), status)
        for fault in ("OVERTEMP", "HOT_SENSOR", "COLD_SENSOR", "COLD_OVERTEMP", "FAN_FAULT",
                      "STOP", "DRIVER_EN_SENSE", "OUTPUT_LOST", "OUTPUT_PRESENT",
                      "INPUT_EFUSE", "CORE0_STALL"):
            with self.subTest(fault=fault):
                self.assertEqual(parse_status(json.dumps(status | {"fault": fault}))["fault"], fault)
        status.update(cold_c=-10.125, cold_valid=1, cold_age_ms=0, cold_status="OK", fan_ready=1, stopped=0)
        self.assertEqual(parse_status(json.dumps(status))["cold_c"], -10.125)
        for changes in ({"cold_c": 126}, {"cold_c": float("nan")}, {"cold_c": "85"},
                        {"cold_valid": 0}, {"hot_age_ms": -1}, {"cold_age_ms": None},
                        {"cold_status": "unknown"}, {"fault": []}, {"fault": "unknown"},
                        {"fan_ready": 2}, {"stopped": "0"}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | changes))
        with self.assertRaises(ValueError):
            parse_status('{"set_mv":12000}')
        status.update(mode="TEMP", active=1, target_c=-5.25, kp=300, ki=5, drive_ma=500, demand_ma=250, duty_pct=50)
        self.assertEqual(parse_status(json.dumps(status)), status)
        for changes in ({"mode": "PID"}, {"target_c": 126}, {"kp": []}, {"ki": 0}, {"duty_pct": 101}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | changes))

        limits = {"unlocked": 1, "hot_cutoff_cc": 8500, "cold_cutoff_cc": 5000,
                  "temp_min_cc": -1000, "temp_max_cc": 5000, "fan_mode": "OFF", "fan_min_rpm": 450,
                  "fan_max_rpm": 4400}
        self.assertEqual(parse_status(json.dumps(status | {"limits": limits}))["limits"], limits)
        for changes in ({"unlocked": True}, {"fan_mode": "DISABLED"}, {"hot_cutoff_cc": 12501},
                        {"cold_cutoff_cc": 4900}, {"fan_min_rpm": 4500}):
            with self.subTest(limits=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | {"limits": limits | changes}))

        limits.update(margin_pct=10, reserve_mw=4000, pd_min_mv=9000, pd_max_mv=17000,
                      pd_qualify_ms=0, slew_ma_per_s=0, temp_drive_floor_ma=100,
                      probe_age_ms=5000, probe_failures=4, temp_max_cc=12500)
        checks = dict.fromkeys(CHECK_NAMES, 1) | {"cold-cutoff": 0}
        status.update(limits=limits, checks=checks, overrides=["set", "budget", "temp"], kp=65535, ki=0,
                      kd=100, polarity="COOL", direction="HEAT", drive_ma=6350, demand_ma=-6350)
        self.assertEqual(parse_status(json.dumps(status)), status)
        legacy_checks = {name: value for name, value in checks.items() if name != "core0-stall"}
        self.assertEqual(parse_status(json.dumps(status | {"checks": legacy_checks}))["checks"], legacy_checks)
        for changes in ({"checks": checks | {"budget": True}}, {"checks": {"budget": 0}},
                        {"overrides": ["budget", "budget"]}, {"overrides": [{}]},
                        {"limits": limits | {"pd_min_mv": 20000}}, {"demand_ma": -6351}, {"kd": -1},
                        {"polarity": "OFF"}, {"direction": None}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                parse_status(json.dumps(status | changes))

    def test_autodiscovery_uses_product_string(self):
        ports = [
            SimpleNamespace(device="peltier", vid=0x2E8A, pid=0x000A, product="USB-C Peltier PD Driver"),
            SimpleNamespace(device="pico", vid=0x2E8A, pid=0x000A, product="Pico"),
            SimpleNamespace(device="demo", vid=0xCAFE, pid=0x4001, product="TinyUSB Device"),
        ]
        serial = Mock()
        status = {"set_mv": 12000, "limit_ma": 3000, "input_mv": 20000, "saved": 1,
                  "boot_ready": 1, "fault": "NONE"}
        for side in ("hot", "cold"):
            status.update({f"{side}_c": None, f"{side}_valid": 0, f"{side}_age_ms": None,
                           f"{side}_status": "MISSING"})
        serial.Serial.return_value.__enter__ = Mock(return_value=Mock(readline=Mock(return_value=json.dumps(status).encode())))
        serial.Serial.return_value.__exit__ = Mock()
        tools = SimpleNamespace(list_ports=SimpleNamespace(comports=lambda: ports))
        with patch.dict("sys.modules", {"serial": serial, "serial.tools": tools}), \
                patch("sys.argv", ["control.py", "status"]), patch("sys.stdout"), patch("time.sleep"):
            self.assertEqual(main(), 0)
        serial.Serial.assert_called_once_with("peltier", 115200, timeout=2, write_timeout=2)

    def test_single_line_status_does_not_consume_next_reply(self):
        status = {"set_mv": 12000, "limit_ma": 3000, "input_mv": 20000, "saved": 1,
                  "boot_ready": 1, "fault": "NONE", "status_version": 2, "pd_status": "PD: ready"}
        for side in ("hot", "cold"):
            status.update({f"{side}_c": None, f"{side}_valid": 0, f"{side}_age_ms": None,
                           f"{side}_status": "MISSING"})
        connection = Mock()
        connection.readline.side_effect = [json.dumps(status).encode("utf-8") + b"\r\n", b"OK RUN\r\n"]
        self.assertEqual(parse_status(exchange(connection, "STATUS")), status)
        self.assertEqual(exchange(connection, "RUN"), "OK RUN")

    def test_status_reads_both_lines_before_next_command(self):
        identity = {"set_mv": 12000, "limit_ma": 3000, "input_mv": 9000, "saved": 0,
                    "boot_ready": 1, "fault": "FAN_VOLTAGE",
                    "pd_status": "PD: 27 W charger (9.0 V 3.00 A), TEC limited to 20.8 W (fan needs ≥15 V charger)"}
        for name in ("hot", "cold"):
            identity.update({f"{name}_c": None, f"{name}_valid": 0, f"{name}_age_ms": None,
                             f"{name}_status": "MISSING"})
        line = json.dumps(identity, ensure_ascii=False).encode("utf-8") + b"\r\n"
        summary = identity["pd_status"].encode("utf-8") + b"\r\n"
        connection = Mock()
        connection.readline.side_effect = [line, summary, b"OK STOP\r\n"]
        self.assertEqual(parse_status(exchange(connection, "STATUS")), identity)
        self.assertEqual(exchange(connection, "STOP"), "OK STOP")
        connection.readline.side_effect = [line, b""]
        with self.assertRaisesRegex(RuntimeError, "Incomplete or invalid charger status"):
            exchange(connection, "STATUS")


if __name__ == "__main__":
    unittest.main()
