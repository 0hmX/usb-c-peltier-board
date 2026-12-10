#!/usr/bin/env python3
"""Configure the driver through its programming USB-C virtual serial port."""
import argparse
from decimal import Decimal, InvalidOperation
import json
import math
import sys
import time


LIMIT_GROUPS = {
    "hot": ("hot_cutoff_cc",),
    "cold": ("cold_floor_cc", "cold_cutoff_cc"),
    "temp": ("temp_min_cc", "temp_max_cc"),
    "fan": ("fan_min_rpm", "fan_max_rpm"),
    "pilot": ("pilot_ma", "pilot_mw"),
    "response": ("rise_hot", "rise_gap", "rise_low_hot", "rise_low_gap", "response_j",
                 "timeout_s", "warm_timeout_s"),
    "detach": ("detach_hot", "detach_gap", "flat_gap", "flat_motion", "step_hot",
               "step_initial_hot", "step_cold"),
}
LIMIT_BOUNDS = {
    "unlocked": (0, 1), "hot_cutoff_cc": (3000, 8500), "cold_floor_cc": (-5500, 4000),
    "cold_cutoff_cc": (1500, 8500), "temp_min_cc": (-5500, 8500), "temp_max_cc": (-5500, 8500),
    "fan_min_rpm": (100, 12000), "fan_max_rpm": (100, 12000), "pilot_ma": (500, 6000),
    "pilot_mw": (1500, 30000), "rise_hot": (1, 64), "rise_gap": (1, 128),
    "rise_low_hot": (1, 64), "rise_low_gap": (1, 128), "response_j": (1, 100),
    "timeout_s": (10, 120), "warm_timeout_s": (10, 120), "detach_hot": (16, 256),
    "detach_gap": (16, 256), "flat_gap": (1, 128), "flat_motion": (1, 32),
    "step_hot": (1, 64), "step_initial_hot": (1, 64), "step_cold": (16, 128),
}


def mill_units(text):
    try:
        value = Decimal(text) * 1000
        if not value.is_finite() or value != value.to_integral_value():
            raise ValueError
        return int(value)
    except (InvalidOperation, ValueError, OverflowError) as error:
        raise argparse.ArgumentTypeError("Use a finite value with at most three decimal places") from error


def temperature_text(text, minimum, maximum):
    try:
        value = Decimal(text)
        if value.is_finite() and minimum <= value <= maximum:
            formatted = f"{value:.2f}"
            if Decimal(formatted) == value:
                return formatted
    except InvalidOperation:
        pass
    raise ValueError(f"Temperature must be {minimum:g} to {maximum:g} °C in 0.01 °C steps")


def target_command(text):
    return f"TARGET {temperature_text(text, -55, 85)}"


def limit_command(group, values):
    fields = LIMIT_GROUPS[group]
    prefix = f"LIMITS {group.upper()}"
    if group == "fan":
        if len(values) == 1 and values[0].lower() in ("any", "off"):
            return f"{prefix} {values[0].upper()}"
        if not values or values[0].lower() != "required":
            raise ValueError("Use fan required MIN_RPM MAX_RPM, fan any, or fan off")
        prefix += " REQUIRED"
        values = values[1:]
    if len(fields) != len(values):
        raise ValueError(f"{prefix} needs {len(fields)} values")
    rendered = []
    for field, text in zip(fields, values):
        minimum, maximum = LIMIT_BOUNDS[field]
        if field.endswith("_cc"):
            rendered.append(temperature_text(text, minimum / 100, maximum / 100))
        else:
            if not text.isascii() or not text.isdecimal() or len(text) > 5 or not minimum <= int(text) <= maximum:
                raise ValueError(f"{field} must be an integer from {minimum} to {maximum}")
            rendered.append(str(int(text)))
    return " ".join((prefix, *rendered))


def gains_command(kp, ki):
    if not 0 <= kp <= 2000 or not 1 <= ki <= 200:
        raise ValueError("Kp must be 0–2000 mA/°C and Ki must be 1–200 mA/(°C·s)")
    return f"GAINS {kp} {ki}"


def configure_commands(voltage, current, run=False, *, mode=None, target=None, gains=None,
                       allow_subambient=None):
    if not 2100 <= voltage <= 15000 or voltage % 100:
        raise ValueError("Voltage must be 2.1–15 V in 0.1 V steps")
    if not 500 <= current <= 6000 or current % 50:
        raise ValueError("Current must be 0.5–6 A in 0.05 A steps")
    result = ["STOP", f"SET {voltage} {current}"]
    if mode is not None:
        if mode not in ("fixed", "temp"):
            raise ValueError("Mode must be fixed or temp")
        result.append(f"MODE {mode.upper()}")
    if target is not None:
        result.append(target_command(target))
    if gains is not None:
        result.append(gains_command(*gains))
    if allow_subambient is not None:
        if allow_subambient not in ("on", "off"):
            raise ValueError("Allow subambient must be on or off")
        result.append(f"ALLOW-SUBAMBIENT {allow_subambient.upper()}")
    result.append("SAVE")
    if run:
        result.append("RUN")
    return result + ["STATUS"]


def exchange(connection, command):
    connection.write((command + "\n").encode("ascii"))
    connection.flush()
    line = connection.readline().decode("ascii", errors="replace").strip()
    if not line:
        raise RuntimeError(f"No response to {command}; check programming USB-C and firmware")
    if line.startswith("ERR"):
        raise RuntimeError(f"{command}: {line}")
    return line


def parse_status(text):
    result = json.loads(text)
    required = {"set_mv", "limit_ma", "input_mv", "saved", "boot_ready", "fault"}
    if not isinstance(result, dict) or not required <= result.keys():
        raise ValueError("The selected serial port is not a compatible PD driver")
    faults = {"NONE", "ADC", "PD", "SETTINGS", "BUS", "LOAD", "LIMIT", "SAVE",
              "OVERTEMP", "HOT_SENSOR", "COLD_SENSOR", "RESET_OR_PROTECTION",
              "COLD_OVERTEMP", "POLARITY_OR_PROBE_SWAP", "PROBE_DETACHED", "FAN_FAULT",
              "STOP", "INTERLOCK_OPEN", "COLD_FLOOR", "TEC_PATH_SENSE", "DRIVER_EN_SENSE",
              "OUTPUT_LOST", "OUTPUT_PRESENT", "INTERLOCK_SELFTEST", "INPUT_EFUSE"}
    fault = result["fault"]
    if not isinstance(fault, str) or fault not in faults:
        raise ValueError("Invalid driver fault")
    statuses = {"WARMUP", "CONVERTING", "OK", "MISSING", "BUS", "ROM_CRC",
                "FAMILY", "PARASITE", "CONVERSION", "CRC", "DATA", "STALE"}
    for name in ("hot", "cold"):
        temperature, valid, age, status = (result.get(name + suffix) for suffix in
                                          ("_c", "_valid", "_age_ms", "_status"))
        if valid not in (0, 1) or status not in statuses:
            raise ValueError(f"Invalid {name} probe status")
        if age is not None and (type(age) is not int or not 0 <= age <= 0xFFFFFFFF):
            raise ValueError(f"Invalid {name} probe age")
        if valid:
            if type(temperature) not in (int, float) or not math.isfinite(temperature) or not -55 <= temperature <= 125 or age is None:
                raise ValueError(f"Invalid {name} temperature")
        elif temperature is not None:
            raise ValueError(f"Invalid {name} probe must report null temperature")
    for name in ("fan_ready", "stopped", "commissioning", "allow_subambient"):
        if name in result and (type(result[name]) is not int or result[name] not in (0, 1)):
            raise ValueError(f"Invalid {name} value")
    thermal_bounds = {"active": (0, 1), "kp": (0, 2000), "ki": (1, 200),
                      "drive_ma": (0, 6000), "demand_ma": (0, 6000), "duty_pct": (0, 100)}
    if result.keys() & (thermal_bounds.keys() | {"mode", "target_c"}):
        if result.get("mode") not in ("FIXED", "TEMP"):
            raise ValueError("Invalid driver mode")
        target = result.get("target_c")
        if type(target) not in (int, float) or not -55 <= target <= 125:
            raise ValueError("Invalid cold-side target")
        for name, (minimum, maximum) in thermal_bounds.items():
            value = result.get(name)
            if type(value) is not int or not minimum <= value <= maximum:
                raise ValueError(f"Invalid {name} value")
    if "limits" in result:
        limits = result["limits"]
        if not isinstance(limits, dict) or limits.get("fan_mode") not in ("REQUIRED", "ANY", "OFF"):
            raise ValueError("Invalid setup limits")
        for name, (minimum, maximum) in LIMIT_BOUNDS.items():
            value = limits.get(name)
            if type(value) is not int or not minimum <= value <= maximum:
                raise ValueError(f"Invalid setup limit {name}")
        if (not limits["temp_min_cc"] <= limits["temp_max_cc"] <= limits["cold_cutoff_cc"] or
                limits["cold_floor_cc"] >= limits["cold_cutoff_cc"] or
                limits["fan_min_rpm"] >= limits["fan_max_rpm"] or limits["pilot_ma"] % 50 or
                limits["rise_low_hot"] > limits["rise_hot"] or limits["rise_low_gap"] > limits["rise_gap"] or
                limits["timeout_s"] > limits["warm_timeout_s"] or limits["step_initial_hot"] > limits["step_hot"]):
            raise ValueError("Inconsistent setup limits")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", help="Serial port; detected automatically when exactly one driver is connected")
    commands = parser.add_subparsers(dest="action", required=True)
    configure = commands.add_parser("configure", help="Save a profile for subsequent explicit USB RUN commands",
                                    description="Set independent voltage and current ceilings. The firmware applies "
                                                "a separate power budget (about 64.6 W at 20 V input).")
    configure.add_argument("voltage", type=mill_units, help="Volts, e.g. 12.0")
    configure.add_argument("current", type=mill_units, help="Amperes, e.g. 3.0")
    configure.add_argument("--run", action="store_true", help="Start now when power and required probes are ready")
    configure.add_argument("--mode", choices=("fixed", "temp"))
    configure.add_argument("--target", help="Cold-side target in Celsius")
    configure.add_argument("--allow-subambient", choices=("on", "off"),
                           help="Legacy FIXED floor toggle. ON on current firmware requires unlock-limits first")
    configure.add_argument("--gains", nargs=2, type=int, metavar=("KP", "KI"))
    commands.add_parser("mode").add_argument("mode", choices=("fixed", "temp"))
    commands.add_parser("target").add_argument("target", help="Cold-side target in Celsius")
    commands.add_parser("gains").add_argument("gains", nargs=2, type=int, metavar=("KP", "KI"))
    limits = commands.add_parser("limits", help="Edit a setup limit while the driver is stopped")
    limits.add_argument("group", choices=LIMIT_GROUPS)
    limits.add_argument("values", nargs="+", metavar="VALUE",
                        help="Values in firmware command order. See firmware/README.md")
    commands.add_parser("unlock-limits", help="Allow limits outside the default safe band while stopped")
    commands.add_parser("lock-limits", help="Lock after restoring limits to the safe band")
    for name in ("status", "run", "stop", "save", "clear", "boot"):
        commands.add_parser(name)
    args = parser.parse_args()
    try:
        if args.action == "configure":
            selected = configure_commands(args.voltage, args.current, args.run,
                                          mode=args.mode, target=args.target, gains=args.gains,
                                          allow_subambient=args.allow_subambient)
        elif args.action == "mode":
            selected = [f"MODE {args.mode.upper()}"]
        elif args.action == "target":
            selected = [target_command(args.target)]
        elif args.action == "gains":
            selected = [gains_command(*args.gains)]
        elif args.action == "limits":
            selected = [limit_command(args.group, args.values)]
        elif args.action in ("unlock-limits", "lock-limits"):
            selected = [args.action.replace("-", " ").upper()]
        else:
            selected = [args.action.upper()]
        import serial
        from serial.tools import list_ports
        if args.port:
            port = args.port
        else:
            matches = [p.device for p in list_ports.comports() if p.vid == 0xCAFE and p.pid == 0x4001]
            if len(matches) != 1:
                raise RuntimeError("Connect one driver or select its programming port with --port")
            port = matches[0]
        with serial.Serial(port, 115200, timeout=2, write_timeout=2) as connection:
            time.sleep(0.15)  # Allow CDC line state to reach the device.
            connection.reset_input_buffer()
            identity = parse_status(exchange(connection, "STATUS"))
            if selected == ["STATUS"]:
                print(json.dumps(identity, indent=2))
                return 0
            if "mode" not in identity and any(cmd.startswith(("MODE ", "TARGET ", "GAINS ")) for cmd in selected):
                raise ValueError("This firmware lacks temperature control")
            if args.action in ("limits", "unlock-limits", "lock-limits") and "limits" not in identity:
                raise ValueError("This firmware lacks runtime setup limits")
            for command in selected:
                response = exchange(connection, command)
                print(json.dumps(parse_status(response), indent=2) if response.startswith("{") else response)
        if args.action == "boot":
            print("Output disabled. The port now re-enumerates as RPI-RP2; copy general_pd.uf2 to its USB drive.")
    except (ImportError, OSError, ValueError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
