#!/usr/bin/env python3
"""Configure the driver through its programming USB-C virtual serial port."""
import argparse
from decimal import Decimal, InvalidOperation
import json
import math
import sys
import time


def mill_units(text):
    try:
        value = Decimal(text) * 1000
        if not value.is_finite() or value != value.to_integral_value():
            raise ValueError
        return int(value)
    except (InvalidOperation, ValueError, OverflowError) as error:
        raise argparse.ArgumentTypeError("Use a finite value with at most three decimal places") from error


def target_command(text):
    try:
        value = Decimal(text)
        if value.is_finite() and -55 <= value <= 50:
            formatted = f"{value:.2f}"
            if Decimal(formatted) == value:
                return f"TARGET {formatted}"
    except InvalidOperation:
        pass
    raise ValueError("Target must be −55 to 50 °C in 0.01 °C steps")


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
                           help="Allow FIXED cooling below 10 °C after SAVE")
    configure.add_argument("--gains", nargs=2, type=int, metavar=("KP", "KI"))
    commands.add_parser("mode").add_argument("mode", choices=("fixed", "temp"))
    commands.add_parser("target").add_argument("target", help="Cold-side target in Celsius")
    commands.add_parser("gains").add_argument("gains", nargs=2, type=int, metavar=("KP", "KI"))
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
