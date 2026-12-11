# USB-C Peltier dev board

A small **general-purpose development board** for driving a Peltier (TEC) module from a USB-C charger. It can **cool or heat**, hold a temperature using two plug-in probes, and runs a 12 V fan for the heatsink. An RP2040 controls everything, and you can change the firmware.

**Status:** The design is complete and has software and CI tests. No board has been fabricated or bench-tested. Converter compensation, plug-in inrush, temperatures under load, surge clamping and current-sense accuracy below 2 V still need bench qualification.

The converter supplies steady DC with adjustable voltage and current limits. An H-bridge reverses polarity to heat or cool. In FIXED mode you choose the direction and limits. In TEMP mode the firmware uses the COLD probe to hold a target temperature. USB lets you change settings and see readings live.

## Choosing a charger

Use a USB-C PD charger with a **fixed 15 V, 18 V or 20 V offer** for the default fan-supervised setup. Check the voltages and currents printed on the charger. The firmware starts with the highest-power eligible offer and favors the higher voltage on a tie. The board needs a confirmed PD contract and at least **5 W of usable TEC budget** after margin, fan and logic power, and converter losses. A 5 V-only or non-PD source keeps the TEC off. A 9 V or 12 V offer also keeps it off with the default fan voltage check.

| Fixed PD offer | Nominal TEC budget | Passes default charger check |
|---|---:|---|
| 5 V only | — | No |
| 9 V × 3 A (27 W) | 17.6 W | No |
| 12 V × 3 A (36 W) | 24.4 W | No |
| 15 V × 3 A or 20 V × 2.25 A (45 W) | 31.1 W | Yes |
| 18 V × 3 A (54 W) | 37.8 W | Yes |
| 20 V × 3 A (60 W) | 42.3 W | Yes |
| 20 V × 5 A (100 W) | 72.3 W | Yes |

The budget is `(voltage × min(current, 5 A) × 0.88 − 3 W) × 0.85`. It leaves a 12% input margin and 3 W for the fan and logic, then assumes 85% converter efficiency. Voltage droop and your configured limits can reduce the actual power. The 100 W offer requires a 5 A e-marked USB-C cable. A 3 A cable caps a 20 V offer at 60 W.

## Why two USB-C ports?

| Port | Use |
|---|---|
| **PD POWER** | Power for the Peltier and fan. Plug a USB-C charger in here. |
| **USB PROGRAM** | Connection to your computer: live status, settings and firmware updates. It also powers the logic on its own, so you can set the board up with no charger connected. |

Two ports let the charger power the Peltier while you watch or adjust it from your computer.

## Quick start

1. Clamp the Peltier between a heatsink and cold plate with a thin thermal interface on both faces. Fit the fan and secure both temperature probes before applying power.
2. Connect the TEC to the XT30, the fan to **FAN**, and the probes to **HOT** (heatsink side) and **COLD** (the side you're controlling). XT30 pin 1 is TEC_A and pin 2 is TEC_B. **Neither TEC terminal is ground. Keep mains-grounded scope leads off both terminals.**
3. Connect your computer to **USB PROGRAM** and set limits that suit your module, for example 12 V and 3 A:

   ```sh
   pip install -r firmware/host/requirements.txt
   python3 firmware/host/control.py configure 12.0 3.0
   ```

4. Plug a suitable USB-C PD charger into **PD POWER** and start:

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

**TEC shutdown for temperature and fan faults is firmware-only.** The development board omits a hardware thermal cutoff. The default checks stop the TEC if HOT goes above 55 °C, COLD goes above 50 °C, a probe stops reporting, or the fan fails its speed check. The [`limits` commands](firmware/README.md#setup-limits) can override these checks. A probe that falls off can still report a valid, cool temperature while the surface overheats.

Retain each probe firmly against the surface it measures and strain-relieve its cable. Keep the PCB clear of condensation and route cables with drip loops. Enclose the assembly or guard exposed hot and cold surfaces, wiring and fan blades. See [assembly and qualification](docs/general-pd-driver.md#assembly-and-qualification).

**PD POWER** has a 10 A backup fuse, an eFuse and surge clamps. The PD eFuse automatically retries after an overload. A 15 V Zener limits the voltage between the PD switch gates and sources.

**USB PROGRAM** has a TVS surge clamp and an eFuse that cuts power above about 5.38 V. PROGRAM has no upstream fuse.

The converter stays off at power-up and reset until the firmware enables it.

## Parts you add

- **Peltier:** any two-wire module within **15 V and 6 A**, for example a TEC1-12706. Larger modules work, just at reduced power.
- **Probes:** two 3-wire DS18B20 probes (red 3V3, yellow DATA, black GND). HOT uses a 3-pin JST PH plug; COLD uses a 4-pin JST XA plug with pin 4 left empty.
- **Fan:** a 12 V PC fan with a tach signal (3- or 4-pin), up to 0.30 A. The 3D view shows a Noctua NF-A8 PWM as an example. The FAN header leaves the PWM pin open so the fan runs at full speed.
- **Thermal assembly:** choose a heatsink, cold plate, clamp and probe retainers. See [Choosing a heatsink and fan](#choosing-a-heatsink-and-fan).
- **Mounting:** four M3 holes, one in each corner. See the [off-board parts list](docs/off-board-bom.csv).

The probe ports are plain 3.3 V GPIO lines, and the I²C bus is on debug pads, so you can use other sensors with your own firmware.

### Choosing a heatsink and fan

The board doesn't depend on any particular heatsink or fan. Choose a heatsink that can dissipate the expected heat load. The fan just has to fit your heatsink and the FAN header limits above. Check the hole spacing on the pair you pick. You may need an adapter.

The hot side has to dump the Peltier's electrical power **plus** the heat it pumps from the cold side. Keep the heatsink below the 55 °C HOT cutoff:

```
heatsink rating (°C/W)  ≤  (55 °C − room temperature) ÷ (Peltier power + heat pumped)
```

At 25 °C room temperature with 72 W going into the TEC and 28 W pumped from the cold side, the heatsink needs about **0.3 °C/W or better**. Allow extra margin for the thermal interface and airflow. Check temperatures with the actual assembly and in both operating directions you intend to use.

## Board

- **Size and stack-up:** 73.3 × 70.45 mm, 4 layers, 1.6 mm thick, 2 oz outer copper.
- **Connector placement:** both USB ports on the left edge, the probes on the right, the TEC output at the top, the fan at the lower left.
- **Power path:** `USB-C charger → fuse → eFuse → PD-qualified switch → TPS55289 buck-boost → 10 mΩ shunt → H-bridge → Peltier`
- **Control:** RP2040, 16 MiB flash, 12 MHz crystal. It shares one I²C bus with the HUSB238 (0x08) and the TPS55289 (0x75).
- **Debug pads:** nine pads for SWDIO, SWCLK, BOOTSEL, RST, 3V3, GND, 5V (logic supply), SCL and SDA.
- **Firmware recovery:** hold the BOOTSEL button and briefly short the reset pad (`TP_RUN`) to GND. Release BOOTSEL when the USB boot drive appears.

| RP2040 pin | Use |
|---|---|
| GP0 / GP1 | I²C SDA / SCL (PD sink and converter) |
| GP2 | Converter enable (low = off) |
| GP3 | Converter fault (active low) |
| GP6 / GP7 | RUN / FAULT LEDs |
| GP8 / GP9 | HOT / COLD probes |
| GP10 | Fan tach |
| GP11 | TEC direction (low = cool) |
| GP12 | PD eFuse fault (active low) |
| GP13 | Converter enable readback |
| GP14 | H-bridge enable (pulled low = off) |
| GP26 / ADC0 | TEC current |
| GP27 / ADC1 | Post-shunt bridge supply voltage |
| GP28 / ADC2 | Qualified PD input voltage |
| GP29 / ADC3 | PROGRAM input voltage |

**Ordering cost.** Four layers, 2 oz outer copper, filled and capped via-in-pad (POFV), and double-sided assembly all affect the quote. JLCPCB Extended parts listed in the BOM can incur feeder setup fees. [Fabrication requirements](docs/pcb-fabrication.md) · [BOM](docs/component-sourcing.csv) · [JLCPCB assembly fees](https://jlcpcb.com/help/article/pcb-assembly-price)

## Why it’s built this way

- **Photovoltaic drivers on all four bridge FETs.** Each switch uses the same gate drive. It can stay on continuously without a bootstrap supply that needs switching to recharge.
- **Parts on both sides and 632 vias in the rendered layout.** Placing parts on both sides keeps the board compact. Vias connect layers for routing, power and heat spreading.
- **Frozen routing.** Every build replays the same reviewed copper, including the high-current paths and USB geometry.
- **Firmware-only thermal and fan protection.** Developers can configure or override the checks to suit their test setup.
- **Fixed USB PD.** The HUSB238 requests a fixed offer and the onboard converter adjusts TEC voltage and current. This works with fixed-voltage chargers without Programmable Power Supply (PPS) support.
- **Different HOT and COLD plugs.** The JST PH and XA housings are physically keyed differently to prevent swapping the probes.

[Design notes and pinouts](docs/general-pd-driver.md) · [Firmware guide](firmware/README.md) · [Open hardware findings](https://github.com/0hmX/usb-c-peltier-board/issues/147).

## Build from source

```sh
bun install --frozen-lockfile
bun x --bun tsc --noEmit
bun test ./tests
bun run dev            # PCB, schematic and 3D view in the browser
bun run build --preview-images --site --use-cdn-javascript --ignore-errors
bun run fabrication:export
```

The site build above mirrors `buildCommand` in [tscircuit.config.json](tscircuit.config.json). The cloud uses `--ignore-errors` so generic build diagnostics can still leave a preview to inspect. The custom command also skips library bundling and type declarations, which stalled or crashed on this board in the cloud. The local type check, board tests and [firmware tests](.github/workflows/firmware.yml) are the release gate.

`src/board/saved-copper.ts` stores the checked traces, vias and pours. The board replays them with `routeRemaining={false}` so a build cannot silently autoroute missing connections or change reviewed geometry. After changing the netlist or copper, run `bun run routing:rebind` to match existing copper to the current source connections. The rebind script preserves trace geometry. Run the routing tests after rebinding to check connectivity, shorts and clearances.
