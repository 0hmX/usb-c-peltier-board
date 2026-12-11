# USB-C Peltier dev board

A small **general-purpose development board** for driving a Peltier (TEC) module from a USB-C charger. It can **cool or heat**, hold a temperature using two plug-in probes, and runs a 12 V fan for the heatsink. An RP2040 controls everything, and you can change the firmware.

This is a dev board, not a finished appliance. It has the basic protections a bench board needs (input fuse and eFuse, surge clamps, output off at power-up, over-temperature cutoff, fan check). Mounting, enclosure and thermal design are up to you.

> **Status:** design files and unit-tested firmware only. No board has been built or bench-tested yet.

## What it does

- **Works with any USB-C PD charger.** The board reads the list of fixed voltages the charger offers (5–20 V) and limits the Peltier power to what that charger can supply. A normal 3 A USB-C cable is fine. Bigger chargers give more cooling power:

  | Charger | Peltier power limit |
  |---|---:|
  | 27 W (9 V) | about 18 W (the fan needs 15 V or more; see below) |
  | 45 W | about 31 W |
  | 65 W | about 46 W |
  | 100 W | about 72 W (the most this board can deliver) |

  The limit leaves a 12% safety margin, 3 W for the fan and logic, and about 15% for losses in the power converter. A 100 W charger needs a USB-C cable rated for 5 A (most chargers only offer 5 A when the cable supports it). With a normal 3 A cable, the same charger gives about 42 W.

- **Cooling and heating.** A smooth, adjustable DC supply (TPS55289, with current and voltage limits) feeds the Peltier through a polarity switch (an H-bridge of MOSFETs). The switch only flips when the current is zero, so the Peltier always sees steady DC, never pulsed PWM.
- **Temperature control.** In TEMP mode the firmware holds the COLD probe at a target temperature and heats or cools as needed. In FIXED mode you set a voltage, current and direction yourself.
- **Live control from a PC.** You can watch and change everything over USB while the board is running.

## Why two USB-C ports?

| Port | Use |
|---|---|
| **PD POWER** | Power for the Peltier and fan. Plug a USB-C charger in here. |
| **USB PROGRAM** | Connection to your computer: live status, settings and firmware updates. It also powers the logic on its own, so you can set the board up with no charger connected. |

Wall chargers only carry power, not data. With two ports you can run the Peltier at full power from a charger **and** watch or adjust it from your computer at the same time.

## Quick start

1. Mount a heatsink and fan on the Peltier's hot side. **Never run a Peltier without a heatsink.**
2. Connect the Peltier to the **TEC** connector (XT30), the fan to **FAN**, and the probes to **HOT** (heatsink side) and **COLD** (the side you're controlling).
3. Connect your computer to **USB PROGRAM** and set limits that suit your module, for example 12 V and 3 A:

   ```sh
   pip install -r firmware/host/requirements.txt
   python3 firmware/host/control.py configure 12.0 3.0
   ```

4. Plug a USB-C charger into **PD POWER** and start:

   ```sh
   python3 firmware/host/control.py run
   python3 firmware/host/control.py status
   ```

To hold a temperature instead, for example 15 °C:

```sh
python3 firmware/host/control.py configure 12.0 3.0 --mode temp --target 15 --run
```

`status` includes a line like `PD: 45 W charger (20.0 V 2.25 A), TEC limited to 31.1 W`. All the commands are in the [firmware guide](firmware/README.md).

## Lights

| LED | Meaning |
|---|---|
| POWER | Logic has power |
| RUN solid | Output on with a 100 W-class charger (about 70 W or more for the Peltier) |
| RUN slow blink | Output on, but power is limited by a smaller charger |
| FAULT slow blink | Charger too weak, no PD, or below 15 V while the fan check is on |
| FAULT solid | Another fault turned the output off (over-temperature, probe lost, fan stopped, eFuse…) |

After a fault, the output stays off until you send `run` again. It starts once the problem has cleared.

## Built-in protection

These checks are on by default. You can change or turn off the firmware checks over USB (`limits` commands) once you know what you're doing. The hardware protections always stay on.

- **Hardware:** input fuse, eFuse and surge clamps on both USB ports. The converter stays off at power-up and reset until the firmware turns it on.
- **Firmware:**
  - over-temperature cutoff: HOT above 55 °C or COLD above 50 °C
  - output off if a probe stops reading
  - fan speed check
  - the power limit set by the charger
  - soft current ramp-up

## Parts you add

- **Peltier:** any two-wire module within **15 V and 6 A**, for example a TEC1-12706. Larger modules work, just at reduced power.
- **Probes:** two 3-wire DS18B20 probes (red 3V3, yellow DATA, black GND). HOT uses a 3-pin JST PH plug; COLD uses a 4-pin JST XA plug with pin 4 left empty.
- **Fan:** a 12 V PC fan (3- or 4-pin) on the FAN header, up to 0.30 A. The reference is a Noctua NF-A8 PWM. PWM isn't connected, so the fan runs at full speed. The fan supply needs a charger offer of **15 V or more**. With a 9 V or 12 V charger, the firmware keeps the Peltier off unless you disable the fan voltage check.
- **Heatsink:** your choice. See [Choosing a heatsink and fan](#choosing-a-heatsink-and-fan).
- **Mounting:** four M3 holes, one in each corner.

The probe ports are plain 3.3 V GPIO lines, and the I²C bus is on debug pads, so you can use other sensors with your own firmware.

### Choosing a heatsink and fan

The board doesn't depend on any particular heatsink or fan. Any heatsink works if it can get rid of the heat. The fan just has to fit your heatsink and the FAN header limits above. The Noctua NF-A8 in this repo is only an example and doesn't come with a heatsink. Check the hole spacing on whatever pair you pick; you may need an adapter.

The hot side has to dump the Peltier's electrical power **plus** the heat it pumps from the cold side. Keep the heatsink below the 55 °C HOT cutoff:

```
heatsink rating (°C/W)  ≤  (55 °C − room temperature) ÷ (Peltier power + heat pumped)
```

- At 25 °C room temperature and the full 72 W, that means about **0.3 °C/W or better**. This usually needs a large finned heatsink with a fan.
- At lower power, a smaller heatsink is fine. The rule tells you how small.

If the heatsink is too small, the HOT probe reaches 55 °C and the firmware turns the Peltier off. That protects the board, but the Peltier will keep shutting off.

## Board

- **Size and stack-up:** 73.3 × 70.45 mm, 4 layers, 1.6 mm thick, 2 oz outer copper.
- **Connector placement:** both USB ports on the left edge, the probes on the right, the TEC output at the top, the fan at the lower left.
- **Power path:** `USB-C charger → fuse → eFuse → HUSB238 PD sink → TPS55289 buck-boost (CC/CV) → 10 mΩ shunt → H-bridge → Peltier`
- **Control:** RP2040, 16 MiB flash, 12 MHz crystal. It shares one I²C bus with the HUSB238 (0x08) and the TPS55289 (0x75).
- **Debug pads:** ten pads for SWD, BOOTSEL, reset, power rails, converter EN and I²C.

| RP2040 pin | Use |
|---|---|
| GP0 / GP1 | I²C SDA / SCL (PD sink and converter) |
| GP2 | Converter enable (pulled low = off) |
| GP6 / GP7 | RUN / FAULT LEDs |
| GP8 / GP9 | HOT / COLD probes |
| GP10 | Fan tach |
| GP11 | TEC direction (low = cool) |
| GP12 | eFuse fault |
| GP13 | Converter enable readback |
| GP14 | H-bridge enable (pulled low = off) |
| GP26–29 | ADC: TEC current, TEC voltage, PD input voltage, PROGRAM voltage |

More detail: [design notes](docs/general-pd-driver.md), [PCB fabrication](docs/pcb-fabrication.md), [part list](docs/component-sourcing.csv), [firmware guide](firmware/README.md).

## Build from source

```sh
bun install --frozen-lockfile
bun run typecheck
bun test ./tests
bun run dev            # PCB, schematic and 3D view in the browser
bun run build --site --preview-images --use-cdn-javascript
bun run fabrication:export
```

The tscircuit cloud runs the same `build` command (set as `buildCommand` in `tscircuit.config.json`). It skips the JavaScript library bundle and type declarations: nobody imports this board as code, and that step crashed the cloud builder.

The saved copper lives in `src/board/saved-copper.ts` (one JSON string, written by the rebind script). After editing parts or routes, run `bun run routing:rebind` and then the routing tests. These tests check connections, shorts and clearances in the layout. They don't prove thermal or electrical performance; that still needs testing on a real board.
