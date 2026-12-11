# Simple USB-C PD Peltier driver

An adjustable **voltage and current limited power driver** for two-wire DC Peltier modules, with two USB-C ports: **PD POWER** for the load and **USB PROGRAM** for firmware and serial configuration. The default module is one **HiLetgo TEC1-12706 from Amazon**, with a **12 V / 3.0 A commissioning profile**. Control uses an **RP2040** with a 12 MHz crystal and 16 MiB QSPI flash. Two **DS18B20 probe ports** monitor the hot and cold sides, and a keyed PC fan header provides fixed **12 V / 0.30 A** fan power.

The locked firmware accepts independent voltage and current ceilings of **2.1–15 V** and **0.50–6.00 A**. With the default budget at 20.0 V measured on the qualified input rail, firmware allows **up to about 64.6 W of TEC output** depending on load and DAC steps. It programs the converter's voltage and current limits to fit a 4.1 A estimated input budget, including 6 W for fan and logic. Use a **100 W, 20 V / 5 A USB-C PD source** and **5 A electronically marked cable**.

## Configure and start over USB

The RP2040 reads fan tach on GP10, input eFuse fault on GP12 and converter enable on GP13. GP2 controls whether the converter can turn on. The firmware in this draft still expects the older interlock hardware.

Connect one [HiLetgo DS18B20 probe](https://www.amazon.com/dp/B00M1PM55K) to **HOT** and another to **COLD** for operation: **red → 3V3, yellow → DATA, black → GND**. Use a 3-position JST PH plug for HOT and a 4-position JST XA plug for COLD; leave COLD position 4 empty. The selected Amazon five-pack has 1 m factory cables; two probes are used. USB `STATUS` reports both temperatures, validity, age and sensor status. By default, output latches off on HOT above 55 °C, COLD above 50 °C, or loss of either fresh reading during operation. One failed read retains the last good sample for up to two seconds from conversion. Firmware checks thermal trends throughout powered operation. The default COLD floor is 10 °C in FIXED mode, with a saved opt-in for colder operation. TEMP accepts targets up to 50 °C and clamps targets below 10 °C to the floor. Below 0.50 A of demand, TEMP tapers the voltage reference toward 0.8 V while keeping the current limit at 0.50 A. The sub-2 V operating range awaits bench validation.

Plug the selected [Noctua NF-A8 PWM 12 V fan](https://www.amazon.com/dp/B00NEMG62M) directly into **FAN**, using its factory 4-pin cable. Its manufacturer-rated maximum draw is **0.08 A / 0.96 W**, within the board's 0.30 A continuous fan budget at a PTC ambient of 60 °C. The Molex 47053-1000 header also accepts compatible 12 V 3- and 4-wire PC fans. Fan power starts with qualified PD and stays on when the Peltier output is stopped. The FAN header uses pin 1 for GND, pin 2 for +12 V, and pin 3 for open-collector tach to RP2040 GPIO10. The default firmware profile requires 600–4400 RPM from fan tach before enabling output and latches off if a measurement window falls outside that range. PWM is unwired, so this Noctua runs at full speed (2200 rpm). Connect directly without the supplied Low-Noise Adaptor. [Selection and specifications](docs/fan-sourcing.json) record the exact 12 V model, Amazon availability and compatibility.

For another module, configure limits within its ratings before connecting PD. The board provides fixed output polarity. Programming USB alone powers the control electronics and probe ports. The probe connectors expose independent 3.3 V GPIO signals for other digital sensors with suitable firmware; the existing SDA/SCL debug pads also expose the I²C bus.

## Mount and wire the board

Mount the board on five M3 standoffs and measure the underside lead clearance. Disconnect both USB cables before wiring. Connect the TEC directly to the two-pin XT30 output using a mating pigtail rated for the load. Keep the board clear of condensation and fit a hot-side heatsink to the TEC.

## Board and build

The **73.4 × 75.4 mm, four-layer board** uses broad power copper, Kelvin shunt sensing, an inner1 ground plane and an inner2 USB ground reference. Both USB ports face left. The TEC, probe and fan connectors are top-entry. The ten marked copper debug pads are excluded from the assembly BOM. The interlock transistors, both eFuses and fan PTC use underside placements. [PCB assembly inventory](docs/component-sourcing.csv)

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

In **Schematic**, use the **Sheet** menu to follow the A4 pages for PD input, TEC power, USB and logic supplies, controller signals, measurements, debug, fan and probes. The MCU units share one physical RP2040; labels carry signals between pages. `tests/schematic.test.tsx` renders the schematics with native rule checks and verifies symbol separation and all 57 MCU package pins.

`index.circuit.tsx` opens the complete native assembly in the dev server's **3D** tab: the board, selected Peltier, two USB cables, both temperature probes, the Noctua fan and their factory cables. The **PCB** and **Schematic** tabs show the driver circuitry. External accessories use `assembly.device` / `assembly.part` CAD geometry and do not add purchased PCB parts or electrical nets. The export also produces `dist/assembly/assembly.html`, `assembly.glb` and `assembly.png`. Supplier component CAD, manufacturer fan CAD and illustrative probe/cable geometry are distinguished in [model provenance](assets/assembly/provenance.json).

See [design and sources](docs/general-pd-driver.md), [JLC inventory](docs/component-sourcing.csv), [stock snapshot](docs/jlc-stock-audit.json), [Amazon probe selection](docs/sensor-sourcing.json), [Amazon fan selection](docs/fan-sourcing.json), and [firmware build and flash instructions](firmware/README.md). The Peltier, probes, fan and cables are separately purchased accessories. USB, power regulation and thermal performance have not been bench-tested. Fabricator acceptance of the stack and via process, followed by hardware qualification, remains necessary before manufacturing release.
