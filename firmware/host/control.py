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
    "cold": ("cold_cutoff_cc",),
    "temp": ("temp_min_cc", "temp_max_cc"),
    "fan": ("fan_min_rpm", "fan_max_rpm"),
    "budget": ("margin_pct", "reserve_mw"),
    "pd": ("pd_min_mv", "pd_max_mv", "pd_qualify_ms"),
    "control": ("slew_ma_per_s", "temp_drive_floor_ma"),
    "probes": ("probe_age_ms", "probe_failures"),
}
CHECK_NAMES = frozenset((
    "budget", "pd-window", "fan-voltage", "delivery", "driver-fault",
    "output-present", "output-limit", "hot-cutoff", "cold-cutoff", "probes",
    "input-efuse", "core0-stall",
))
LIMIT_BOUNDS = {
    "unlocked": (0, 1),
    **{field: (-5500, 12500) for group in ("hot", "cold", "temp") for field in LIMIT_GROUPS[group]},
    "fan_min_rpm": (1, 65535), "fan_max_rpm": (1, 65535),
}
RUNTIME_BOUNDS = {
    **{field: (0, 65535) for group in ("budget", "pd", "control", "probes") for field in LIMIT_GROUPS[group]},
    "margin_pct": (0, 100), "temp_drive_floor_ma": (0, 6350),
    "probe_failures": (0, 255),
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
    return f"TARGET {temperature_text(text, -55, 125)}"


def limit_command(group, values):
    prefix = f"LIMITS {group.upper()}"
    if group == "check":
        if len(values) != 2 or values[0].lower() not in CHECK_NAMES or values[1].lower() not in ("on", "off"):
            raise ValueError(f"Use check NAME on/off. Names are {', '.join(sorted(CHECK_NAMES))}")
        return f"{prefix} {values[0].upper()} {values[1].upper()}"
    fields = LIMIT_GROUPS[group]
    if group == "pd" and len(values) == 2:
        fields = fields[:2]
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
        minimum, maximum = (LIMIT_BOUNDS | RUNTIME_BOUNDS)[field]
        if field.endswith("_cc"):
            rendered.append(temperature_text(text, minimum / 100, maximum / 100))
        else:
            if not text.isascii() or not text.isdecimal() or len(text) > 5 or not minimum <= int(text) <= maximum:
                raise ValueError(f"{field} must be an integer from {minimum} to {maximum}")
            number = int(text)
            if field == "temp_drive_floor_ma" and number % 50:
                raise ValueError(f"{field} must use 50 mA steps")
            rendered.append(str(number))
    return " ".join((prefix, *rendered))


def gains_command(*gains, unlocked=False):
    if len(gains) not in (2, 3):
        raise ValueError("Use KP KI [KD]")
    kp, ki = gains[:2]
    kd = gains[2] if len(gains) == 3 else 0
    if unlocked:
        if any(not 0 <= gain <= 65535 for gain in gains):
            raise ValueError("Unlocked gains must be between 0 and 65535")
    elif not (0 <= kp <= 2000 and 1 <= ki <= 200 and 0 <= kd <= 2000):
        raise ValueError("Kp must be 0–2000 mA/°C, Ki 1–200 mA/(°C·s), and Kd 0–2000 mA·s/°C")
    return "GAINS " + " ".join(map(str, gains))


def polarity_command(polarity):
    if polarity not in ("cool", "heat"):
        raise ValueError("Polarity must be cool or heat")
    return f"POLARITY {polarity.upper()}"


def configure_commands(voltage, current, run=False, *, mode=None, target=None, gains=None,
                       polarity=None, unlock_limits=False):
    result = ["STOP"]
    if unlock_limits:
        if not 0 <= voltage <= 65535 or not 0 <= current <= 65535:
            raise ValueError("Unlocked SET takes unsigned 16-bit millivolts and milliamperes")
        result.append("UNLOCK LIMITS")
    else:
        if not 2100 <= voltage <= 15000 or voltage % 100:
            raise ValueError("Voltage must be 2.1–15 V in 0.1 V steps")
        if not 500 <= current <= 6000 or current % 50:
            raise ValueError("Current must be 0.5–6 A in 0.05 A steps")
    result.append(f"SET {voltage} {current}")
    if mode is not None:
        if mode not in ("fixed", "temp"):
            raise ValueError("Mode must be fixed or temp")
        result.append(f"MODE {mode.upper()}")
    if polarity is not None:
        result.append(polarity_command(polarity))
    if target is not None:
        result.append(target_command(target))
    if gains is not None:
        result.append(gains_command(*gains, unlocked=unlock_limits))
    result.append("SAVE")
    if run:
        result.append("RUN")
    return result + ["STATUS"]


def exchange(connection, command):
    connection.write((command + "\n").encode("ascii"))
    connection.flush()
    line = connection.readline().decode("utf-8", errors="replace").strip()
    if not line:
        raise RuntimeError(f"No response to {command}; check programming USB-C and firmware")
    if line.startswith("ERR"):
        raise RuntimeError(f"{command}: {line}")
    if command == "STATUS":
        status = parse_status(line)
        if "pd_status" in status and status.get("status_version", 1) == 1:
            summary = connection.readline().decode("utf-8", errors="replace").strip()
            if summary != status["pd_status"]:
                raise RuntimeError("Incomplete or invalid charger status")
    return line


def wait_for_discharge(connection):
    deadline = time.monotonic() + 2
    while parse_status(exchange(connection, "STATUS")).get("discharging", 0):
        if time.monotonic() >= deadline:
            raise RuntimeError("Output is still discharging")
        time.sleep(0.05)


def parse_status(text):
    result = json.loads(text)
    required = {"set_mv", "limit_ma", "input_mv", "saved", "boot_ready", "fault"}
    if not isinstance(result, dict) or not required <= result.keys():
        raise ValueError("The selected serial port is not a compatible PD driver")
    faults = {"NONE", "ADC", "PD", "SETTINGS", "BUS", "LOAD", "LIMIT", "SAVE",
              "OVERTEMP", "HOT_SENSOR", "COLD_SENSOR", "COLD_OVERTEMP", "FAN_FAULT",
              "STOP", "DRIVER_EN_SENSE", "OUTPUT_LOST", "OUTPUT_PRESENT",
              "INPUT_EFUSE", "CORE0_STALL", "CHARGER_WEAK", "FAN_VOLTAGE"}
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
    version = result.get("status_version", 1)
    if type(version) is not int or version not in (1, 2):
        raise ValueError("Unsupported STATUS version")
    for name in ("fan_ready", "stopped", "discharging"):
        if name in result and (type(result[name]) is not int or result[name] not in (0, 1)):
            raise ValueError(f"Invalid {name} value")
    has_overrides = "checks" in result or "overrides" in result
    floor_pct = "drive_floor_pct" if version >= 2 else "duty_pct"
    thermal_bounds = {"active": (0, 1), "kp": (0, 65535 if has_overrides else 2000),
                      "ki": (0, 65535) if has_overrides else (1, 200),
                      "drive_ma": (0, 6350), "demand_ma": (-6350, 6350), floor_pct: (0, 100)}
    if "kd" in result:
        thermal_bounds["kd"] = (0, 65535 if has_overrides else 2000)
    if result.keys() & {"polarity", "direction"}:
        if result.get("polarity") not in ("COOL", "HEAT") or result.get("direction") not in ("COOL", "HEAT"):
            raise ValueError("Invalid driver polarity")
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
    checks = result.get("checks", {})
    if has_overrides:
        if (not isinstance(checks, dict) or checks.keys() not in (CHECK_NAMES, CHECK_NAMES - {"core0-stall"}) or
                any(type(value) is not int or value not in (0, 1) for value in checks.values())):
            raise ValueError("Invalid protection checks")
        overrides = result.get("overrides")
        if (not isinstance(overrides, list) or
                any(not isinstance(name, str) or name not in LIMIT_GROUPS.keys() | {"set", "gains"}
                    for name in overrides) or len(set(overrides)) != len(overrides)):
            raise ValueError("Invalid limit overrides")
    if "limits" in result or has_overrides:
        limits = result.get("limits")
        if not isinstance(limits, dict) or limits.get("fan_mode") not in ("REQUIRED", "ANY", "OFF"):
            raise ValueError("Invalid setup limits")
        bounds = LIMIT_BOUNDS | RUNTIME_BOUNDS if has_overrides else LIMIT_BOUNDS
        for name, (minimum, maximum) in bounds.items():
            value = limits.get(name)
            if type(value) is not int or not minimum <= value <= maximum:
                raise ValueError(f"Invalid setup limit {name}")
        if (limits["temp_min_cc"] > limits["temp_max_cc"] or
                (checks.get("cold-cutoff", 1) and limits["temp_max_cc"] > limits["cold_cutoff_cc"]) or
                limits["fan_min_rpm"] >= limits["fan_max_rpm"]):
            raise ValueError("Inconsistent setup limits")
        if has_overrides and (limits["pd_min_mv"] > limits["pd_max_mv"] or limits["temp_drive_floor_ma"] % 50):
            raise ValueError("Inconsistent runtime limits")
    if "pd_status" in result:
        summary = result["pd_status"]
        if not isinstance(summary, str) or not summary.startswith("PD: ") or "\n" in summary or "\r" in summary:
            raise ValueError("Invalid charger summary")
    return result


def print_status(status):
    print(json.dumps(status, indent=2, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", help="Serial port; detected automatically when exactly one driver is connected")
    commands = parser.add_subparsers(dest="action", required=True)
    configure = commands.add_parser("configure", help="Save an output profile",
                                    description="Set independent voltage and current ceilings. The firmware applies "
                                                "a separate power budget based on the USB-C charger.")
    configure.add_argument("voltage", type=mill_units, help="Volts, e.g. 12.0")
    configure.add_argument("current", type=mill_units, help="Amperes, e.g. 3.0")
    configure.add_argument("--unlock-limits", action="store_true", help="Unlock before SET and save the unlocked profile")
    configure.add_argument("--run", action="store_true", help="Start now when power and required probes are ready")
    configure.add_argument("--mode", choices=("fixed", "temp"))
    configure.add_argument("--target", help="Cold-side target in Celsius")
    configure.add_argument("--polarity", choices=("cool", "heat"))
    configure.add_argument("--gains", nargs="+", type=int, metavar="GAIN", help="KP KI [KD]")
    commands.add_parser("mode").add_argument("mode", choices=("fixed", "temp"))
    commands.add_parser("polarity").add_argument("polarity", choices=("cool", "heat"))
    commands.add_parser("target").add_argument("target", help="Cold-side target in Celsius")
    commands.add_parser("gains").add_argument("gains", nargs="+", type=int, metavar="GAIN", help="KP KI [KD]")
    limits = commands.add_parser("limits", help="Edit a setup limit while the driver is stopped")
    limits.add_argument("group", choices=(*LIMIT_GROUPS, "check"))
    limits.add_argument("values", nargs="+", metavar="VALUE",
                        help="Values in firmware command order. See firmware/README.md")
    commands.add_parser("unlock-limits", help="Allow limits outside the default safe band while stopped")
    commands.add_parser("lock-limits", help="Lock after restoring limits to the safe band")
    for name in ("status", "run", "stop", "save", "boot"):
        commands.add_parser(name)
    args = parser.parse_args()
    try:
        if args.action == "configure":
            selected = configure_commands(args.voltage, args.current, args.run,
                                          mode=args.mode, target=args.target, gains=args.gains,
                                          polarity=args.polarity, unlock_limits=args.unlock_limits)
        elif args.action == "mode":
            selected = [f"MODE {args.mode.upper()}"]
        elif args.action == "polarity":
            selected = [polarity_command(args.polarity)]
        elif args.action == "target":
            selected = [target_command(args.target)]
        elif args.action == "gains":
            selected = [gains_command(*args.gains, unlocked=True)]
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
            matches = [p.device for p in list_ports.comports()
                       if p.product == "USB-C Peltier PD Driver" and
                       (p.vid, p.pid) in {(0x2E8A, 0x000A), (0xCAFE, 0x4001)}]
            if len(matches) != 1:
                raise RuntimeError("Connect one driver or select its programming port with --port")
            port = matches[0]
        with serial.Serial(port, 115200, timeout=2, write_timeout=2) as connection:
            time.sleep(0.15)  # Allow CDC line state to reach the device.
            connection.reset_input_buffer()
            identity = parse_status(exchange(connection, "STATUS"))
            if selected == ["STATUS"]:
                print_status(identity)
                return 0
            if "mode" not in identity and any(cmd.startswith(("MODE ", "TARGET ", "GAINS ")) for cmd in selected):
                raise ValueError("This firmware lacks temperature control")
            if "polarity" not in identity and any(cmd.startswith("POLARITY ") for cmd in selected):
                raise ValueError("This firmware lacks polarity control")
            if args.action in ("limits", "unlock-limits", "lock-limits") and "limits" not in identity:
                raise ValueError("This firmware lacks runtime setup limits")
            if "checks" not in identity and (
                    getattr(args, "unlock_limits", False) or
                    (args.action == "limits" and args.group in ("check", "budget", "pd", "control", "probes"))):
                raise ValueError("This firmware lacks the requested runtime overrides")
            for command in selected:
                response = exchange(connection, command)
                if command == "STOP" and "discharging" in identity:
                    wait_for_discharge(connection)
                if command == "STATUS":
                    print_status(parse_status(response))
                else:
                    print(response)
        if args.action == "boot":
            print("Output disabled. The port now re-enumerates as RPI-RP2; copy general_pd.uf2 to its USB drive.")
    except (ImportError, OSError, ValueError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
