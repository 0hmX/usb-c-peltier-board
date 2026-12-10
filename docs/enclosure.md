# Enclosure and guard specification

The native CAD models a dry electronics enclosure alongside a separately guarded heatsink assembly. Orient the board component-side up, USB ports on the left. Mount the board above and upstream of the cold-side wiring so condensate drains away from the PCB. Use the actual connector, cable and STOP harness samples to verify the panel before cutting production parts.

| Feature | Drawing and acceptance requirements |
| --- | --- |
| Board and mounts | PCB 73.4 × 75.4 mm, 1.6 mm nominal. With the Circuit TSX origin, the lower-left corner is (−40.0, −38.85) mm. Five Ø3.2 mm non-plated holes are at (−35.3, −33.4), (−35.3, −8.6), (−35.3, 31.85), (28.5, −33.7) and (28.5, 31.85) mm. Use five M3 standoffs with captive bases secured from underneath the empty tray. Install the PCB from above after fixing the standoffs and use screws within the Ø7.5 mm board envelope. This avoids the need to fit a nut driver between the standoffs and board components. |
| Underside insulation | Fit a rigid, flame-retardant insulating sheet at least 1 mm thick below the PCB, between the five chassis standoffs. Measure the maximum projection below the board across all solder joints, XT30 and USB lead tails, and underside packages on a first article. Set the PCB underside at least 3 mm above that measurement, measured from the top of the sheet. An 8 mm clear standoff is a prototype starting point if the projection is 5 mm or less. Check the gap after tightening and applying plug side-load. |
| USB panel | Locate both cable insertion axes at board y = +10.0 mm (PD 20V) and −20.0 mm (PROGRAM), at the left PCB edge. The native model places the receptacle faces at x ≈ −40.24 mm and the insertion axes at z ≈ 2.5 mm above the top surface. Confirm the vertical datum from a first article. Use two separate openings sized to the selected plugs, with removable rigid bezels bearing against the connector shell shoulders. The native bezel opens 11 × 6 mm around the shell with a 12.4 × 7.2 mm relief at the outer edge, deburr and relieve the outer face to clear the actual overmold. Confirm both plug orientations seat fully and connector loads travel into the panel and center standoff. Label the apertures independently. |
| STOP panel | Put the Albright ED125A-27 in a separately supported insulating enclosure on the dry operator side, clear of USB plugs, airflow and heat. Use a Ø25 mm center bore and two Ø5.5 mm mounting holes on 48 mm centers. Leave the Ø58 mm mushroom and pull-reset travel unobstructed. Label it STOP and fit a tool-removable cover over the contacts and cable lugs. |
| Lid and service | Provide at least 35 mm between PCB top and lid over the vertical connectors as a prototype envelope. Confirm the installed TEC and fan plugs, latch access and cable bend radii. Use small insulated light pipes or labeled windows over PWR, RUN and FLT. Mount the lid with tools and leave service access to BOOTSEL, RST, GND and SWD from the top. Disconnect both USB cables before opening. Use PROGRAM alone for low-energy recovery after closing the power wiring compartment. |
| Cable outlets and anchors | Route TEC, probe and fan cables sideways inside the lid to captive grommets or cable glands. Provide tie saddles on the chassis on both sides of the drip partition. One anchor per cable should take the pull before the PCB plug sees it. Anchor the STOP power and interlock harnesses separately. Leave enough slack to unplug each connector with power removed. |
| Hot-side assembly | Hold the TEC between flat heat spreaders with matching thermal interface material and a spring-loaded clamp following the module manufacturer's load specification. Retain both normally closed thermostats on the hot spreader close to the TEC and attach the HOT probe independently. Enclose accessible hot metal with a ventilated guard supported by the chassis. |
| Fan | Use an 80 mm finger guard wherever blades are reachable. Size the inlet, outlet and grille to the actual fan frame and mounting pattern. Orient airflow through the heat sink and out of the enclosure. Verify that the full load and fan strain relief leave the airflow path clear. |
| Condensate | Put a rigid drip partition between the cold assembly and electronics. Seal the cold spreader perimeter with closed-cell insulation, leave a low-point drain away from the PCB, and add drip loops outside cable entries. Qualify with the assembly tilted through its intended mounting angles. |

Verify STOP with the lid installed, check the USB bezels under repeated mating and side-load, and confirm fan and hot surfaces are inaccessible through openings. Run a hot-side soak at the intended ambient and power, record component and connector temperatures, and observe the drip path during a representative condensation cycle. See the thermostat mounting and wiring requirements in the interlock guide. [Interlock wiring](hardware-interlock.md)

## STOP and thermostat harness

| Qty | Accessory | Connection |
| --- | --- | --- |
| 1 | Albright ED125A-27 latching, 2-pole NC STOP | Pole A is the main NC power contact, rated 125 A continuous with a 650 A emergency break rating at 48 V DC. Pole B is the isolated NC auxiliary, rated 15 A at 24 V DC resistive. Press to open both and pull to reset. [Drawing and ratings](https://www.albrightinternational.com/wpcms/wp-content/uploads/2025/04/ED125-Data-Sheet.pdf) · [Orderable assembly](https://www.arc-components.com/ed125a-27-albright-emergency-disconnect-switch-125a-48v-max-with-auxiliary.html) |
| 1 | Lumonic HKW9700 NC, IT-008270 | 70 °C ±5 °C, rated 8 A at 24 V DC. Opens the TEC lead. Use the supplied leads. [Part and DC rating](https://www.it-tronics.de/lumonic-hkw9700-temperaturschalter-flach-700c-50c-oeffner-nc-max-ac-250v-5a-max-dc-24v-8a-kabel-70mm-21x8x4mm-thermoschalter-bimetall-ksd9700-motoren-netzteile-heizluefter/it-008270) |
| 1 | Sensata/Airpax 67L070, 70 °C NC | Opens the isolated loop at J_THERMO. [Mounting and reset specification](hardware-interlock.md) |
| 1 | Amass XT30U-M pigtail with 16 AWG stranded copper | Mates with the board's female J_TEC. Check marked polarity. [Connector data](https://www.rotorama.com/assets/docs/bae76e5fdfd79e5ff9e41b743533a9f2/47768-1/amass-xt30u-konektor-manual-en.pdf) |
| 2 | JST XHP-2 with SXH-001T-P0.6 crimp contacts | Use 22 AWG stranded copper and label both ends STOP or THERMO. |

```text
J_TEC pin 1 (TEC+) ── STOP pole A (main NC) ── HKW9700 NC ── TEC+
J_TEC pin 2 (TEC−) ──────────────────────────────────────── TEC−
J_STOP pins 1–2 ── STOP pole B (auxiliary NC)
J_THERMO pins 1–2 ── 67L070 NC
```

Use 16 AWG stranded copper for the added TEC runs, and size insulated step-down crimp splices to the actual thermostat and module lead gauges. Crimp insulated M8 ring lugs sized for 16 AWG to the main contacts and tighten to 8.5–10 N·m. Boot both studs. Crimp matching insulated 6.3 mm female quick-disconnects for the auxiliary pair. Tug-check every termination. With both USB cables removed, confirm continuity at each pole with the switch reset, an open circuit at each pole with STOP pressed, and isolation between the two circuits.

Bundle TEC+ and TEC− together outside the dry STOP compartment. Run the STOP auxiliary pair separately from TEC power and switch terminals. Use separate captive strain reliefs at the PCB, STOP enclosure and drip barrier. Keep all wiring clear of the fan and fin exits. Clamp the HKW9700 body against the flat spreader with a heat-resistant retainer and strain-relieve its leads separately. Bolt the 67L070 nearby. Bench-check each thermostat independently for trip, current interruption and reset. Check auxiliary continuity at the board's interlock current, about 2.5 mA. After a trip, verify releasing STOP or cooling the thermostats leaves the firmware inhibited until explicit USB RUN.

## Native CAD dimensions

Dimensions are in millimetres relative to the PCB top and the Circuit TSX XY origin. The GLB contains separate solid tray, bezel, lid, actuator, clamp, partition, drain, sink and guard parts. The cable meshes show connector clearance. Use the harness wiring above for the installation. Verify component and cable fit on a first article.

| Native part | Dimensions and location |
| --- | --- |
| Electronics tray | 87 × 86 mm outside, x = −45 to +42 and y = −43 to +43. The floor runs from z = −12.7 to −10.5. Its five Ø3.4 holes use the actual PCB mount centers. |
| Lid | 3 mm thick, underside z = +36.4. Four Ø3.2 mm corner fastener holes and three Ø1.8 mm light-pipe holes. Fit insulated light pipes and use threaded inserts sized to the actual hardware. |
| Panel STOP | A 75 × 70 × 85 mm outboard enclosure envelope. The Ø25 mm bore is centered at (5, −126, 19). The Ø58 mm head and rear body are clearance envelopes. Check terminal boots, wire bends, cover access and effective operator clearance on the prototype. |
| Harness routing | Five individual exits above the PCB on the right wall. External clamp saddles align with the exits and the sealed holes through the 3 mm drip partition at x = +64. Use captive, insulated hardware. Route fan slack to the dry saddle. |
| Cold-side management | The 98 × 92 mm condensate tray surrounds the cold spreader and drains through a Ø6 mm spigot at x = 159.5, y = −14. Slope and seal a fabricated tray toward the spigot. Fit closed-cell insulation and a hose draining away from the board. |
| Thermal stack | The 40 × 40 mm TEC is centered at (112, 24, 18.8). Its hot face meets the 5 mm aluminum spreader on the nominal 80 × 80 × 26 mm fin envelope. The cold plate is 54 × 54 × 4 mm. Four M3 clamp positions lie on a 46 × 46 mm square. |
| Guard and fan | The 88 × 88 × 47 mm hot-side guard uses 3 mm slots aligned with the fins. The lower grille has 3.15 mm maximum bar gaps and four Ø4.4 mm holes on 71.5 mm centers. Provide free inlet clearance below the grille and keep the side outlets clear. Verify accessibility and airflow on the fabricated enclosure. |

## Thermal target and default

Commission the round-four profile at **12 V / 4.0 A (48 W maximum selected electrical output)** after the required hardware interlocks are present and verified. Keep the 72 W mode for a qualified thermal assembly. The firmware HOT trip is 55 °C. The continuous hot-face operating target remains 45 °C. [Round-four firmware profile and limits](https://github.com/0hmX/usb-c-peltier-board/blob/7b3a99e8bbd4288d92f4c029c3a3eb0d21ef487f/firmware/README.md)

Allow for **72 W electrical input to the TEC plus 60 W cold-side heat** when specifying the maximum-load heatsink. At an inlet ambient of **25 °C**, allow at most **0.15 °C/W from the hot ceramic face to the inlet air** at 132 W total. Allocate ≤0.02 °C/W to the interface and spreader and ≤0.13 °C/W to the heatsink with the selected fan and guards fitted. Use a heat-load fixture to measure the assembled thermal resistance and log the hot-face temperature at equilibrium. Treat 60 W as an engineering load allowance and measure the actual cold-side load. The modeled fin size defines packaging geometry. Its thermal resistance and the NF-A8 PWM’s performance through the assembled guards require measurement.

Use a thin, even layer of electrically nonconductive thermal grease at both ceramic interfaces on flat, clean plates. Use spring washers and insulated bushings on the four M3 fasteners. Tighten in diagonals by small increments and set the preload from the actual module supplier’s compression specification. Check hot and cold plates for bending and retain the preload through thermal cycling. [Thermoelectric mounting guidance](https://ferrotec.com.sg/product/thermo/technical_reference_guide/6/) · [NF-A8 PWM specifications](https://www.noctua.at/en/products/nf-a8-pwm/specifications)

Run `bun run assembly` to generate `dist/assembly/assembly.glb`, a PNG, a local viewer and provenance. The CAD exports are intended for prototype fit review. Verify STOP travel, wire bend radii, guard access, fan clearance, electrical insulation and the drainage path with physical parts.
