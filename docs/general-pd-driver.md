# General USB-C PD Peltier driver

## Scope and limits

One two-wire output with adjustable constant-voltage and constant-current limits. **PD POWER** supplies the load; **USB PROGRAM** provides native USB configuration, firmware updates and logic power. The panel carries a latching STOP and separate PD and PROGRAM labels. Three status LEDs and 10 copper debug pads support setup and development.

The default module is [HiLetgo TEC1-12706, Amazon ASIN B00M1PM7H6](https://www.amazon.com/dp/B00M1PM7H6). Its listing specifies 40 × 40 × 3.6 mm and two modules per package; this board drives one. During selection, that listing showed 50+ purchases in the past month, 564 ratings and 4.3/5; [diymore's TEC1-12706 listing](https://www.amazon.com/dp/B01IUVSSHW) showed 100+, 354 ratings and 4.4/5. These changing, potentially pooled listing statistics support choosing a familiar consumer module, without establishing the world's best-selling Peltier.

The [Hebei reference datasheet](https://www.hebeiltd.com.cn/peltier.datasheet/TEC1-12706.pdf) describes a related TEC1-12706 variant with 6.4 A maximum, 14.4 V maximum and 50 W maximum heat pumping at a 25 °C hot side. It does not certify the Amazon batch. Qualify purchased samples and their thermal installation; electrical watts are not watts of cooling.

| Setting | Prototype target |
| --- | --- |
| Commissioning profile | 12.0 V / 3.00 A, set explicitly for the enclosed assembly |
| Saved profile | Starts after qualified PD, healthy tach and fresh probes when restart is permitted |
| Voltage ceiling | 2.1–15.0 V, 0.1 V steps |
| Current ceiling | 0.50–6.00 A, 0.05 A steps |
| Power ceiling | 72 W nominal selected V × I |
| Power input | Qualified 20 V / 5 A contract; 100 W source and 5 A e-marked cable |
| Programming input | USB 2.0 data and 5 V logic supply |
| Fan output | Fixed 12 V, 0.30 A / 3.6 W continuous budget at 60 °C PTC ambient; qualified PD only |
| Temperature ports | Two independent powered DS18B20 inputs on GPIO8 / GPIO9 |
| Board | 73.4 × 75.4 mm, nominal 1.6 mm, four layers, routed power/signals and ground pours |

Voltage is regulated **before the 10 mΩ shunt**, which drops approximately 55 mV at 5.5 A plus wiring losses. USB STATUS reports approximate voltage at the TEC terminal. The 2.1 V setting floor provides nominal margin above the converter's 2 V current-sense common-mode accuracy boundary after the shunt. Current regulation under overload can reduce output below that boundary; low-voltage accuracy and short-circuit behavior need bench validation. IC, shunt and divider tolerances remain uncalibrated.

For other modules, set ceilings within their allowed operating limits, allowing for tolerances. A two-wire Peltier provides no identity or ratings to the driver. This revision supplies fixed-polarity output, provides a HOT probe cutoff and optional COLD-side temperature regulation, reports both temperatures, and powers a fan.

## Power and control architecture

`100 W PD source → 5 A cable → 7 A fuse → qualified PFET path → TPS55289 CC/CV stage → 10 mΩ shunt → Peltier`

- **CYPD3177** requests MIN=MAX=20 V and COARSE=5 A/FINE=0. Two common-source AO4407A PFETs gate fused power into the qualified rail. Specify firmware 3.10D or later/date code after 2047 because [Infineon documents older minimum-voltage behavior](https://community.infineon.com/t5/Knowledge-Base-Articles/CYPD3177-EZ-PD-BCR-Device-Firmware-Updates/ta-p/251759). PD-port D+/D− are unconnected. VDDD has 1 µF and two 100 nF bypasses.
- **TPS55289** integrates its four power MOSFETs and an average-output-current loop using ISP/ISN and the shunt. MODE is grounded for I²C address 0x75. A 130 kΩ / 10 kΩ EN divider gives approximately 17.22 V UVLO; PD FAULT independently clamps EN.
- **Logic power:** LMR50410 supplies auxiliary 5 V from fused PD VBUS. TPS2116 selects the higher of that rail and programming USB 5 V, with reverse blocking between ports. Its output, `LOGIC_5V`, supplies converter VCC and the TLV75533 3.3 V regulator. Programming USB has no path to qualified PD VIN or the TEC. At qualified PD input, the auxiliary supply provides the converter's required external VCC operating voltage. Converter EN remains LOW during programming-only power.
- **USB PROGRAM:** RP2040 provides native USB CDC and ROM BOOTSEL/UF2 flashing. Both CC pins have separate 5.1 kΩ sink resistors; orientation pairs connect to USB_DP/USB_DM through USBLC6-2SC6 protection and separate 27 Ω series resistors at the MCU. The protection's VBUS bias uses local LOGIC_5V to avoid its steering diodes backfeeding the programming connector. Firmware detects that connector's VBUS separately and disconnects USB when absent. The Abracon ABM8-272-T3 12 MHz crystal uses two 15 pF loads and a 1 kΩ damping resistor. W25Q128JVSIQ supplies 16 MiB QSPI flash. These choices follow [Raspberry Pi’s hardware guide](https://datasheets.raspberrypi.com/rp2040/hardware-design-with-rp2040.pdf).
- **Attach capacitance:** the PD receptacle sees 7.1 µF nominal through the fuse (4.7 µF USB, 2.2 µF auxiliary input and two 100 nF bypasses), or 8.52 µF with a blanket +20%. Raw PROGRAM has 1 µF. Both are below the [10 µF receptacle limit described by TI](https://www.ti.com/document-viewer/lit/html/SSZTB15/GUID-9C081873-D60C-462A-ABFB-9A4E87F564F0); downstream switched-bank inrush still needs measurement.
- **Reset safety:** an NPN clamps converter EN by default, biased from LOGIC_5V. An NMOS releases it only while MCU GPIO2 actively grants permission; its gate has a pull-down. GPIO2 is separate from the ROM USB/QSPI boot interface. MCU reset, blank firmware, lost control supply and watchdog reset remove permission.
- **Startup.** Every power-up requires explicit USB RUN or START, even with a saved profile. RUN needs one second of qualified PD, two seconds of healthy fan tach, a closed interlock and fresh HOT and COLD readings, then commissions at up to 1.5 A and 15 W until the thermal response is verified. Firmware commits a restart inhibit before releasing EN, then writes and verifies converter settings before OE can turn on.
- **Faults.** USB STOP, opening the planned hardware interlock, losing qualified PD during operation and protective faults latch output OFF across power cycles. Reconnecting PD and sending CLEAR leave the latch in place. Successful USB RUN or START requires the closed interlock and normal startup checks. Two consecutive four-sample averages above either electrical setting plus 600 mV or 600 mA trip the measured-limit latch. [Firmware instructions](../firmware/README.md)
- **Input faults:** F_USB feeds the SMBJ22A clamp on PD_SURGE_IN ahead of the TPS26630. The TVS rating is 35.5 V at 16.9 A. The 24.9 kΩ / 10 kΩ UVLO divider sets a 4.19 V nominal rising threshold so the TPS26630 can pass the initial 5 V contract within its 4.5 V minimum operating range. The eFuse monitors the surge rail and disconnects VBUS_FUSED to the 30 V PD controller and power FETs at approximately 23 V nominal. Its 4.02 kΩ setting gives a 4.5 A nominal current limit. Four filled and capped vias in the exposed ground pad conduct heat into inner1. The bottom fused and raw power copper maintain at least 0.5 mm separation. Verify hot-plug and sustained-fault behavior, including the peak seen downstream while the eFuse responds. [TI TPS26630 datasheet](https://www.ti.com/lit/ds/symlink/tps2663.pdf)
- **PROGRAM input:** TPS259474A passes normal USB 5 V to the TPS2116 power mux. Its separate OVLO divider uses 35.7 kΩ / 10 kΩ and sets a nominal 5.48 V rising trip. A 360 kΩ series resistor limits current into the existing EN clamp. Verify the voltage at the TPS2116 during the eFuse response interval. [TI TPS259474A datasheet](https://www.ti.com/lit/ds/symlink/tps25947.pdf)

Internal feedback ratio 0.0752 caps converter DAC full-scale at about 15.96 V. Firmware accepts a nominal ceiling of 15 V and 72 W. It also derates commanded output using measured PD voltage, an 8 W input allowance for the fan and logic, and 85% assumed TEC converter efficiency to estimate total input at 4.5 A or less.

The post-shunt TEC voltage divider uses 100 kΩ / 13 kΩ, so firmware scales the ADC voltage by 113/13. The nominal 3.3 V ADC full scale represents 28.68 V at the TEC terminal. At the converter’s 24.5 V maximum OVP trip point, ADC1 sees 2.82 V nominal or 2.87 V with the ±1% resistor tolerances at their highest-voltage corner. [TPS55289 datasheet §6.5](https://www.ti.com/lit/ds/symlink/tps55289.pdf#page=6)

The switching network uses approximately 395 kHz, a 4.7 µH coil, four 10 µF / 50 V input MLCCs plus 100 µF / 35 V bulk, four 22 µF / 25 V pre-shunt MLCCs, and 100 µF / 25 V post-shunt bulk. Sense filtering is 10 Ω per tap plus 220 nF differential. Compensation starts with TI EVM values of 27.4 kΩ / 4.7 nF / 100 pF. Validate these over the full range and actual capacitor DC bias. At assumed 90% efficiency, 72 W output requires 80 W before auxiliary/connector losses; continuous capability is unmeasured. Lower-power PD contracts are rejected.

## Temperature probes and fan power

The default probes are two units from the [HiLetgo DS18B20 five-pack, Amazon B00M1PM55K](https://www.amazon.com/dp/B00M1PM55K), with 1 m factory cables. The live Amazon selection showed **In Stock**, **Amazon's Choice**, **100+ bought in the past month**, **378 ratings**, and **4.5/5**. The [selection snapshot](sensor-sourcing.json) records the observation and geometry limits. These are popularity signals for the selected listing.

HOT uses a three-position JST PH header with PHR-3 and SPH-002T-P0.5S contacts for 24–30 AWG. COLD uses a four-position JST XA header with XAP-04V-1 and SXA-001T-P0.6 contacts for 22–28 AWG and 0.8–1.9 mm insulation OD. Both use **pin 1 = 3V3/red, pin 2 = DATA/yellow, pin 3 = GND/black**. Leave COLD position 4 empty. Use JST crimp tooling and verify the actual conductor and insulation sizes. Both COLD inputs run directly to their ESD shunt within 4.6 mm of top copper before branching to the sensor circuit. The PH is 2.0 mm pitch, the shrouded XA is 2.5 mm with its own latch, and the open fan header is 2.54 mm with the PC fan key. Verify the three captive harnesses will only mate with their designated ports on the first article. Power one DS18B20 per port using all three wires. Confirm the lead assignments on replacement probes. [JST PH](https://www.jst.com/wp-content/uploads/2021/08/ePH-new.pdf) · [JST XA](https://www.jst.com/wp-content/uploads/2021/01/eXA-WB-new.pdf)

Each supply uses a local bypass capacitor and a 100 Ω, 0.25 W resistor. At 3.3 V it limits a supply-to-ground short to about 33 mA and drops about 0.15 V at a DS18B20's 1.5 mA maximum active current. Each two-line PESD3V3S2UT protects the supply and DATA at the cable entry. Separate 4.7 kΩ pull-ups and 100 Ω data resistors connect HOT to GPIO8 (physical pin 11) and COLD to GPIO9 (physical pin 12).

The [DS18B20 datasheet](https://www.analog.com/media/en/technical-documentation/data-sheets/ds18b20.pdf) specifies the 1-Wire protocol, ROM and scratchpad CRC, and up to 750 ms conversion time. Firmware schedules conversions in the background and reports `hot_c`, `cold_c`, validity, age and status through USB. Both modes require fresh readings from both probes. A single 1-Wire error retains the last good value until it is two seconds old. Two consecutive errors or stale data latch the corresponding sensor fault during active operation, including TEMP dwell. Fresh HOT above 55 °C or COLD above 50 °C trips the temperature cutoffs. FIXED has a 10 °C COLD floor unless the override is saved. TEMP reports clamping targets below 10 °C. The I²C converter uses address 0x75.

In TEMP mode, the firmware uses a slow PI loop to adjust the converter's current limit after each valid COLD conversion. The configured voltage reference stays fixed. The profile and live PD input budget bound output power. At low demand the converter cycles at a 0.50 A limit with at least 10 seconds in each automatic on or off interval. Probe or converter faults take the output offline immediately. Configure the mode, target and gains through USB and save them after STOP. [Firmware commands and telemetry](../firmware/README.md#configure-temperature-mode)

A dedicated [TI LMR50410XDBVR](https://www.ti.com/lit/ds/symlink/lmr50410.pdf) buck converts qualified PD to fixed 12 V. Its 1 V feedback reference and 110 kΩ / 10 kΩ divider set nominal 12.0 V. A 33 µH coil and two 22 µF / 25 V output capacitors follow the manufacturer's 12 V reference topology. VIN and EN both use `VBUS_QUALIFIED`, so programming-only power cannot run the fan. The fan stays powered when the TEC output is stopped. The regulator is rated 1 A. Use a continuous fan budget of 0.30 A at up to 60 °C local PTC ambient. Littelfuse specifies 0.37 A holding current at 60 °C and 0.50 A at 20 °C for the fitted 1812L050/30PR. [Littelfuse derating table](https://www.littelfuse.com/assetdocs/resettable-ptcs-1812l-datasheet?assetguid=ca5c80cb-504e-4a8a-8e74-0107520a1717#page=3)

The keyed **Molex 47053-1000** header connects **pin 1 = GND, pin 2 = +12 V through F_FAN, pin 3 = tach, pin 4 = PWM NC**. The connector-side ESD clamp and 10 kΩ / 10 nF filter feed a gate protected by a BZT52C12S shunt. The 12 V Zener is specified at 11.4–12.7 V at 5 mA. Verify the 2N7002 gate transient with the selected harness. The transistor has a separate 3.3 V pull-up to GP10. Firmware expects two pulses per revolution and checks four successive 500 ms windows within 600–4400 RPM before RUN. Check fan startup and PTC hold current at the intended temperature. [Fan preparation and interlock guide](hardware-interlock.md)

The selected fan is the **[Noctua NF-A8 PWM, Amazon B00NEMG62M](https://www.amazon.com/dp/B00NEMG62M)**, the standard beige/brown 12 V model. [Noctua's specifications](https://www.noctua.at/en/products/nf-a8-pwm/specifications) give **0.08 A maximum / 0.96 W**, a factory 4-pin plug and 200 mm sleeved cable, **2200 rpm**, **32.67 CFM**, an SSO2 bearing and **six-year warranty**. It plugs directly into the existing header and runs at full speed with PWM unconnected; use the direct cable without the Low-Noise Adaptor. The 80 × 80 × 25 mm frame is 81 × 81 × 27 mm with its anti-vibration pads. Amazon US showed **In Stock**, **$17.95**, **500+ bought in the past month**, **4.9/5 with 2,269 ratings**, sold by **Noctua Cooling Solutions** and shipped by **Amazon**, checked 14 October 2026. [The selection record](fan-sourcing.json) distinguishes US availability from other delivery regions. The fan and cable are external accessories outside the JLCPCB assembly BOM. The hot-side heatsink requirements are in the enclosure specification. [Thermal design and qualification](enclosure.md#thermal-target-and-default)

## Hardware interlock

The normally closed panel STOP and hot-side thermostat are wired in series from J_STOP to J_THERMO, the board thermal switch and a current receiver. A loop open or a single harness conductor shorted to ground pulls down TPS55289 EN through dedicated hardware and drives GPIO11 HIGH. A closed loop pulls GP11 LOW. Hardware disable does not depend on the RP2040. The fan stays powered on qualified PD. [Interlock wiring and parts](hardware-interlock.md) · [Panel and mounting dimensions](enclosure.md)

## Parts, cables and debug

| Role | Selected source |
| --- | --- |
| Peltier | [HiLetgo TEC1-12706, Amazon B00M1PM7H6](https://www.amazon.com/dp/B00M1PM7H6) |
| Both temperature probes | [HiLetgo DS18B20 five-pack, Amazon B00M1PM55K](https://www.amazon.com/dp/B00M1PM55K); two used, 1 m factory leads |
| Fan and factory cable | [Noctua NF-A8 PWM 12 V, Amazon B00NEMG62M](https://www.amazon.com/dp/B00NEMG62M); one used, 200 mm factory cable, 0.08 A maximum |
| HOT probe header | JST B3B-PH-K-S(LF)(SN), C131339, three positions at 2.0 mm |
| COLD probe header | JST B04B-XASK-1(LF)(SN), C264994, four positions at 2.5 mm |
| Probe protection | Panasonic ERJ-UP3F1000V, C1870099, and Nexperia PESD3V3S2UT,215, C84276, one of each per port |
| Fixed 12 V fan supply | TI LMR50410XDBVR, C2841056 / Sunlord SWPA8040S330MT, C83467 |
| PC fan header | Molex 47053-1000, C240840; [manufacturer drawing](https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/470/47053/470531000_sd.pdf) |
| PD sink | CYPD3177-24LQXQT, C2952489; [Infineon datasheet](https://www.infineon.com/assets/row/public/documents/24/49/infineon-cypd3177-24lqxq-datasheet-en.pdf) |
| Both USB receptacles | GCT USB4085-GF-A, C7095263; [manufacturer](https://gct.co/connector/usb4085), 5 A rating |
| PD PFET pair | AO4407A, C16072; [AOS datasheet](https://www.aosmd.com/sites/default/files/res/datasheets/AO4407A.pdf) |
| CC/CV converter | TPS55289RYQR, C5942077; [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf), [EVM](https://www.ti.com/tool/TPS55289EVM) |
| Main inductor | Bourns SRP1265A-4R7M, C780205; [manufacturer drawing](https://www.bourns.com/docs/product-datasheets/srp1265a.pdf) |
| Current shunt | TA-I RLM25FEER010, C192580; 10 mΩ, 1%, 2 W |
| Native USB MCU | Raspberry Pi RP2040, C2040; [datasheet](https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf) |
| MCU flash / crystal | Winbond W25Q128JVSIQ, C97521 / Abracon ABM8-272-T3, C20625731; [official reference design](https://datasheets.raspberrypi.com/rp2040/hardware-design-with-rp2040.pdf) |
| Reverse-blocking logic mux | TPS2116DRLR, C3235557; [TI datasheet](https://www.ti.com/lit/ds/symlink/tps2116.pdf) |
| USB data protection | USBLC6-2SC6, C7519; [ST datasheet](https://www.st.com/resource/en/datasheet/cd00050750.pdf) |
| Auxiliary 5 V / logic 3.3 V | LMR50410Y5FQDBVRQ1, C2871822 / TLV75533PDBVR, C404027; [buck](https://www.ti.com/lit/ds/symlink/lmr50410-q1.pdf), [LDO](https://www.ti.com/lit/ds/symlink/tlv755p.pdf) |
| Interlock harness | Albright ED125A-27 two-pole STOP, Sensata 67L070 interlock thermostat, Lumonic HKW9700 TEC power thermostat, Uchihashi Estec Y2F one-shot thermal link and two JST XHP-2 housings. [Harness BOM](enclosure.md#stop-and-thermostat-harness) |
| Keyed TEC output | Female AMASS XT30UPB-F30.G.Y, C108769, pin 1 TEC positive, pin 2 GND. The connector's catalog current exceeds 8 A. Qualify the mated pair, leads and PCB under sustained load. |
| POWER / RUN / FAULT | Yellow KT-0603Y C2287 / green KT-0603YG C2289 / red KT-0603R C2286 |
| Both USB cables | [Cable Matters 201440](https://www.cablematters.com/pc-1532-123-usb-c-20-charging-cable-with-240w-power-delivery.aspx), 1 m, 5 A, e-marked, USB 2.0 data |

The [PCB inventory](component-sourcing.csv) lists 188 purchased placements across 83 JLC SKUs. The [dated stock audit](jlc-stock-audit.json) records historical availability. Confirm availability and assembly options when quoting both PCB sides and the through-hole placements.

Use wire rated for the configured current at the installation temperature. Seller lengths and gauges vary. Qualify extensions with the connector and module harness. Both selected USB cables support data, although PD POWER uses only power/CC. The model distinguishes their roles by color and labels; these are illustrative cable shapes.

POWER indicates 3.3 V logic supply, RUN indicates enabled output and FAULT indicates a latched fault. The **10 debug pads** expose SWDIO, SWCLK, BOOTSEL, RST (RUN/reset), 3V3, GND, LOGIC5V, driver EN, SCL and SDA. They are 1.5 mm copper pads, with no fitted component or JLC SKU. BOOTSEL connects to QSPI chip-select through 1 kΩ; hold it to GND during reset to enter the ROM loader without buttons. The top silkscreen marks the ten debug pads, USB port roles, interlock headers, probe pinout, TEC polarity, FAN pin 1 and status LEDs.

## PCB routing and fabrication

The four-layer layout combines broad top power copper, local inner2 power areas, a whole-board inner1 ground plane and a separate inner2 ground reference beneath USB. Capacitor ground banks and nearby ground stitches connect the return copper. Separate Kelvin branches leave the inner edges of the shunt lands; power-pour notches keep load current out of those branches. USB, QSPI, clock, control, fan and sensor signals are checked against their source connections and no-connect assignments.

Physical checks inspect rendered pads, wires, plated holes, vias and pours, alongside the original electrical net partition. They cover missing connections, shorts, floating copper, clearances, minimum widths and drills; narrowly identified thermal via-in-pad exceptions require the specified fabrication process. Validation results belong to the final rendered artifact and do not substitute for electrical or thermal measurements.

Specify **JLC041621-7628**, nominal **1.6 mm**, **2 oz outer / 1 oz inner copper**, and **epoxy-filled, planarized, copper-capped POFV** for exposed-pad thermal vias. [PCB fabrication requirements](pcb-fabrication.md) contain the exact layer thicknesses, 90 Ω USB geometry, local power-width exceptions and acceptance checks. The 6 A / 72 W setting remains a design target until the assembled board is qualified at the intended ambient and airflow.

## Assembly and qualification

Use the five mount coordinates, USB bezels, measured lead-tail clearance and cable strain relief in the [enclosure and guard specification](enclosure.md).

The default entrypoint contains a native `assembly.device`, with the board and `assembly.part` CAD geometry visible together in the local dev server's **3D** tab. This follows the [tscircuit assembly API](https://docs.tscircuit.com/guides/advanced-assembly). Peltier and cable geometry add no PCB footprints or electrical nets. The installed `assembly.cable` API requires PCB connector or motor endpoints; these external accessories use explicit geometry tied to the actual board connectors without introducing artificial peripheral PCBs.

The assembly export consumes the final circuit JSON and actual placement. Imported supplier meshes are identified as supplier CAD. The native accessories include the Peltier, both probes, the Noctua fan, the enclosure and guards, and cable routes. The insulating sheet and standoffs are modeled against the five PCB mount holes. The fan uses manufacturer CAD; the Amazon Peltier uses its listed envelope, while probe housings and cable routes illustrate connectivity. [Provenance](../assets/assembly/provenance.json) records sources and fallbacks, and generated provenance includes the circuit JSON hash. These models are not fit-qualified mechanical CAD.

Fit the hot-side heatsink, cold plate, probe retainers and module clamping hardware before applying power. Use five M3 standoffs and a rigid insulating sheet under the PCB. Keep all lead ends clear of the insulator and the metal heatsink. Restrain the cables to the enclosure near their connectors.

Disconnect PD and programming USB before changing any wiring. Mate the female XT30UPB-F30.G.Y with a preterminated XT30U-M pigtail using 18 AWG or heavier wire rated for the load. Strip the lead ends to the insulated splice manufacturer's specification, crimp with the matched tool, and tug-test each connection. For earlier screw-terminal boards, fit ferrules sized to the wire and approved by the terminal manufacturer. Verify cooling polarity before installing the cold-side load. [AMASS connector specification](https://www.lcsc.com/product-detail/C108769.html)

Keep the board above the cold plate and out of the condensation path. Route each probe and TEC lead through a drip loop whose lowest point sits below its board connector. For condensation-prone installations, apply a material-compatible IPC-CC-830 conformal coating to the clean, dry assembly. Mask all connector mating surfaces, movable contacts and service pads before coating, and cure per the coating manufacturer's instructions. Keep the board dry and provide a drain path for condensate. [Coating application guide](https://mgchemicals.com/downloads/application-guides/Application%20Guide-Conformal%20Coatings.pdf)

Use a ventilated guard to prevent fingers reaching the converter, the inductor and the heatsink. Keep hands clear while energized and allow cooling after unplugging. Check touch temperatures and cable temperatures at the intended load, ambient and airflow before handing the assembly to an operator.

Before manufacture, review the generated copper and drill files against the [fabrication requirements](pcb-fabrication.md), including stackup, exposed-pad via treatment, power transitions and USB references. Bench-check USB enumeration/UF2/recovery; both orientations and simultaneous supplies; backfeed/inrush; explicit RUN after a saved-profile boot and corrupt/interrupted saves; PD detach/reset; current/voltage tolerances and compensation; short circuit and output-off discharge; watchdog/control-supply loss; HOT cutoff and probe-loss behavior; live current-limit steps, low-current dwell and temperature-loop tuning; and sustained connector/cable/board temperatures. Native tests and a firmware cross-build do not establish these measurements.
