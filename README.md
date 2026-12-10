# Simple USB-C PD Peltier driver

An adjustable **voltage and current limited power driver** for two-wire DC Peltier modules, with two USB-C ports: **PD POWER** for the load and **USB PROGRAM** for firmware and serial configuration. The default module is one **HiLetgo TEC1-12706 from Amazon**, at **12 V / 4.0 A**. Control uses an **RP2040** with a 12 MHz crystal and 16 MiB QSPI flash. Two **DS18B20 probe ports** monitor the hot and cold sides, and a keyed PC fan header provides fixed **12 V / 0.30 A** fan power. A latching panel **STOP** and a hot-side thermostat form an interlock that clamps converter enable and reports an open loop on GPIO11.

Nominal settings cover **2.1–15 V**, **0.50–6.00 A**, and **72 W maximum V × I**. Use a **100 W, 20 V / 5 A USB-C PD source** and **5 A electronically marked cable**. The converter's hardware feedback loop limits current; firmware sets the limits and rejects combinations exceeding the power budget.

## Configure and start over USB

1. Fit the Peltier's hot-side heatsink and connect it to `J_TEC` through the STOP harness, with the intended cooling polarity.
2. Fit both probes, plug in the tach fan and close the panel STOP and thermostat loop before connecting power. Connect a computer to **USB PROGRAM**. Install the host tool's requirements, then run `python3 firmware/host/control.py configure 12.0 4.0` from the repository root.
3. Connect **PD POWER**. With qualified PD, healthy fan tach, fresh probes and the interlock closed, send explicit USB `RUN`. After a stop, fault or active-session power loss, resolve the cause, close the loop and send `RUN` to rearm. The programming cable can be removed while the output runs.

**POWER**, **RUN**, and **FAULT** LEDs show supply, output and fault state. USB commands change/save limits, stop/start output and enter the RP2040's ROM BOOTSEL loader for drag-and-drop UF2 flashing. A blank board defaults to 12 V / 4.0 A with output OFF until configured or explicitly started. Protective faults latch OFF. The 4.0 A commissioning profile is also the round-four firmware default. The revised round-four firmware requires explicit USB RUN on every boot, starts at up to 1.5 A and 15 W until it verifies thermal response, and supervises the TPS55289 EN level on GP13. [Firmware PR #59](https://github.com/0hmX/usb-c-peltier-board/pull/59)

Connect two DS18B20 probes to **HOT** and **COLD**, using **red → 3V3, yellow → DATA, black → GND**. Use a 3-position JST PH plug for HOT and a 4-position JST XA plug for COLD. Leave COLD position 4 empty. USB `STATUS` reports temperatures, freshness and probe faults. The default firmware latches OFF above 55 °C at HOT or 50 °C at COLD. Both modes require both probes, and FIXED defaults to a 10 °C COLD floor. [Selected DS18B20 probes](https://www.amazon.com/dp/B00M1PM55K)

Plug the selected [Noctua NF-A8 PWM 12 V fan](https://www.amazon.com/dp/B00NEMG62M) directly into **FAN**, using its factory 4-pin cable. Its manufacturer-rated maximum draw is **0.08 A / 0.96 W**, within the board's 0.30 A continuous fan budget at a PTC ambient of 60 °C. The Molex 47053-1000 header also accepts compatible 12 V 3- and 4-wire PC fans. Fan power starts with qualified PD and stays on when the Peltier output is stopped. The FAN header uses pin 1 for GND, pin 2 for +12 V, and pin 3 for open-collector tach to RP2040 GPIO10. Pin 4 (PWM) is open, so this Noctua runs at full speed (2200 rpm). Connect directly without the supplied Low-Noise Adaptor. [Selection and specifications](docs/fan-sourcing.json) record the exact 12 V model, Amazon availability and compatibility.

For another module, configure limits within its ratings before connecting PD. The board provides fixed output polarity. Programming USB alone powers the control electronics and probe ports. The probe connectors expose independent 3.3 V GPIO signals for other digital sensors with suitable firmware; the existing SDA/SCL debug pads also expose the I²C bus.

## Mount and wire the board

Fit five M3 standoffs, an insulating sheet and USB shell-support bezels. Measure the underside lead tails before selecting standoff height and route the fan, TEC and probe wires through strain relief. Fit the panel STOP, hot-side thermostat, fan grille and drip barrier before operating the assembly. [Enclosure and guard specification](docs/enclosure.md)

Disconnect both USB cables before wiring the Peltier. Use a 16 AWG XT30U-M pigtail and insulated crimp connections. Route **TEC+** through pole A of the latching, 2-pole NC Albright ED125A-27 (125 A continuous, 48 V DC emergency switching) and the 70 °C HKW9700 (8 A at 24 V DC). Route **TEC−** directly to the module. STOP pole B goes to `J_STOP` in series with the separate 70 °C thermostat at `J_THERMO` and the on-board TMP709 interlock. Pressing STOP opens both contacts and the fan stays powered on qualified PD. [Harness BOM and routing](docs/enclosure.md#stop-and-thermostat-harness)

Mount the electronics above the cold plate. Route the probe and TEC cables down into drip loops before they rise to the PCB. Fit a ventilated guard over hot components and wait for the board and heatsink to cool before handling. See the [assembly instructions](docs/general-pd-driver.md#assembly-and-qualification).

## Board and build

The **103.4 × 75.4 mm, four-layer board** uses broad power copper, Kelvin shunt sensing, an inner1 ground plane and an inner2 USB ground reference. Both USB ports face left. The TEC, probe, fan and interlock connectors are top-entry. The ten marked copper debug pads are excluded from the assembly BOM. The interlock transistors, input protection and fan PTC use underside placements. [PCB assembly inventory](docs/component-sourcing.csv)

```sh
bun install --frozen-lockfile
bun run typecheck
bun test ./tests
bun run build --site --preview-images --use-cdn-javascript
bun run scripts/build-assembly.ts
bun run fabrication:export
bun run dev
```

Cloud builds use tscircuit’s default pipeline to generate the preview site (`dist/index.html`), preview images, circuit JSON and JavaScript library exports from source. The dev server displays the PCB, schematic and native 3D assembly directly from source. Run `bun run assembly` locally for standalone 3D exports.

Routing checks compare the original net partition and inspect actual pads, traces, vias and pours for connectivity, shorts, clearances and legal dimensions. `tests/routing.test.tsx` invokes physical and native checks explicitly for the saved copper. These checks do not establish thermal performance or USB compliance.

Hand-placed trace, via and pour geometry is kept in `src/board/routing-data.json`; the routing TSX files retain the electrical branches and their constraints. After editing source order or saved routes, run `bun run routing:rebind` to regenerate source associations without changing copper geometry, then rerun the routing tests. An optional output path, such as `bun run routing:rebind work/final.circuit.json`, saves the same circuit render for further audits without rendering again. Preserve `sourcePort` on local constrained branches; leave it unset on global supply trunks so they do not inherit a bypass capacitor's short-route limit.

Fabrication targets **JLC041621-7628**, nominal **1.6 mm**, **2 oz outer / 1 oz inner copper**, with **epoxy-filled, copper-capped vias (POFV)** wherever thermal vias intersect exposed solder lands. The USB pair uses a calculator-derived 90 Ω target. [Fabrication requirements](docs/pcb-fabrication.md) record the exact stack, via process, measured local power-width exceptions and required bench qualification.

TEC, HOT, COLD and FAN sit along the right board edge, with the sensor protection parts inboard and the assembly cables following the same connector placements. Both USB ports use the [GCT USB4085-GF-A through-hole receptacle](https://gct.co/connector/usb4085): its two rows of eight drilled contacts are intentional. The small via arrays around the converter connect VIN, VOUT and ground copper between layers and help spread heat; they are not mounting holes. Retain these arrays and the exposed-pad fill/cap process described above.

Circuit TSX uses explicit parts, coordinates, purchasing identifiers and pin connections. Small files group the programming supply, RP2040, sensing, fan power and status/debug circuitry; CAD geometry calculations stay in the assembly model file.

In **Schematic**, use the **Sheet** menu to follow the ten A4 pages: PD input, adjustable TEC power, USB/logic supplies, RP2040 signals, RP2040 power, permission/measurements, LEDs/debug, fan power, temperature probes, and STOP. The MCU units share one physical RP2040; labels carry signals between pages. `tests/schematic.test.tsx` renders the schematics with native rule checks and verifies symbol separation and all 57 MCU package pins.

`index.circuit.tsx` opens the complete native assembly in the dev server's **3D** tab: the board, selected Peltier, two USB cables, both temperature probes, the Noctua fan and their factory cables. The **PCB** and **Schematic** tabs show the driver circuitry. External accessories use `assembly.device` / `assembly.part` CAD geometry and do not add purchased PCB parts or electrical nets. The export also produces `dist/assembly/assembly.html`, `assembly.glb` and `assembly.png`. Supplier component CAD, manufacturer fan CAD and illustrative probe/cable geometry are distinguished in [model provenance](assets/assembly/provenance.json).

See [design and sources](docs/general-pd-driver.md), [JLC inventory](docs/component-sourcing.csv), [stock snapshot](docs/jlc-stock-audit.json), [Amazon probe selection](docs/sensor-sourcing.json), [Amazon fan selection](docs/fan-sourcing.json), and [compatible firmware build/flash instructions](https://github.com/0hmX/usb-c-peltier-board/blob/ef3e3244506c68f6ad7fd5920c5f3c1fcbd2570a/firmware/README.md). The Peltier, probes, fan and cables are separately purchased accessories. USB, power regulation and thermal performance have not been bench-tested. Fabricator acceptance of the stack and via process, followed by hardware qualification, remains necessary before manufacturing release.
