# Rev-2 sensor strip

Hardware is untested. This 44 × 26 mm, four-layer sensor strip uses the two-ADC decision in the [rev-2 architecture](../../docs/rev2/architecture.md#decisions). It retains the specified ADS1219IRTER and JST XA probe headers. Components are populated on both faces. Firmware and hardware validation are pending.

## PCB layout

The strip uses the JLC041621-7628 four-layer stack at 1.6 mm, with 2 oz outer and 1 oz inner copper. Inner 1 is a continuous ground plane. Copper stays at least 1 mm inboard of the profile. Two 3.2 mm non-plated holes have local copper keep-outs.

The four top-entry XA headers form a row along the probe edge. Turn the cable bundles toward that edge above the plugs. Both Qwiic exits point toward Control along the exposed right edge. The ESD arrays sit at their respective connectors.

Each ADC takes separate REFP and REFN sense traces from the pads of its local reference bypass capacitor. The probe-bias and AVDD feeds branch separately. The eight 10 nF input filters sit behind the ADCs on the reverse side, with pin-to-capacitor escapes under 3 mm in the board plane. The ground plane shields those escapes. Route data is checked in and replayed by the board source.

## Connections and population

J5 and J6 are Qwiic in/out on the same bus, with pins GND, 3.3 V, SDA, SCL in that order. Both plugs face the panel's exposed right edge. Start at 100 kHz with the 2.2 kΩ pull-ups on Control. Leave R5/R6 unpopulated in that configuration. Fit them for a standalone test only when the host has no pull-ups. Use one 3.3 V source, keep expansion loading within Control's 50 mA allocation, and validate 150 pF per line and up to 300 mm total cable. FB1 filters the analog supply. Both ADS1219s take REFP and AVDD from the same `EXC` net as the probe bias. Their reference negative, AGND, DGND and exposed pads share the local ground.

| Bus | 7-bit address | Device |
| --- | --- | --- |
| Private Power | 0x40 / 0x41 | CH1 INA226, shunt/A and B |
| Private Power | 0x42 / 0x43 | CH2 INA226, shunt/A and B |
| Private Power | 0x52 | AP33772S |
| Qwiic | 0x44 | U1 ADS1219, A1 high and A0 low through R101, J1/J2 |
| Qwiic | 0x45 | U2 ADS1219, A1 high and A0 high through R201, J3/J4 |
| Qwiic | 0x49 | U3 TCA9537, fixed address |
| Qwiic | User-assigned | Expansion devices must avoid 0x44, 0x45 and 0x49 |

J1/J2 are CH1 HOT/COLD, and J3/J4 are CH2 HOT/COLD. Each ADC uses AIN0/AIN1 for HOT and AIN2/AIN3 for COLD. Each locking JST XA header uses pins 1–4 for FORCE+, SENSE+, SENSE− and FORCE− respectively. For a two-wire NTC, join pins 1/2 and 3/4 at the probe-side adapter, as close to the element as practical. For a four-wire PT100, keep all four leads separate to the element.

| RefDes | Default NTC | PT100 per-port override |
| --- | --- | --- |
| R11/R21/R31/R41 | 10.0 kΩ, 0.1% | 4.42 kΩ, 0.1% (C2075687) |
| R12/R22/R32/R42 | 0 Ω | 2.00 kΩ, 0.1%, 5 ppm/°C (C19684187) |

Populate exactly one value per row for each port and record the mode in the saved profile. The [JLC sourcing snapshot](sourcing.csv) includes both BOM overlays. Pass `--inject-props '{"pt100Ports":[2,4]}'` to the standalone build to select the PT100 population for J2 and J4, for example. The two 2.2 MΩ pull-ups drive a disconnected sense lead high. A 1 kΩ series resistor protects each sense input and the mux's FORCE− input. Two 10 nF capacitors provide input filtering. A TPD4E05U06 array shunts transients from all four leads at each header. Measure leakage and recovery across temperature and humidity.

## Conversion and faults

On startup preload U3's P0 output latch low before configuring P0 as an output. P1/P2 report the ADCs' active-low DRDY signals, and P3 remains an input. P0 low selects SENSE− for all four minus inputs. P0 high selects the corresponding FORCE− node. Allow settling before each single-shot conversion. As a starting point for a plugged probe, 2 ms exceeds five nominal RC time constants including the NTC divider impedance. Test the worst open lead as well, where the 2.2 MΩ pull-up and 10 nF give a 22 ms time constant.

Let `K = 2^23`. For conversions with external reference `EXC`, let `d = code_diff / (K × gain)`, `s = code_sense− / K` and `f = code_force− / K`. Use gain 1 for the single-ended reads and keep the samples close in time.

- **NTC, gain 1.** With negligible wire resistance, `R ≈ (10 kΩ ∥ 2.2 MΩ) × d / (1 − s − d)`. Nominal `d` is 0.20–0.86 over +60 to −10 °C. Screen initial fault windows at `d < 0.09` (short or lost excitation), `d > 0.93` (open), or `s > 0.05` (return/sense wiring fault). Check the resulting temperature against the configured probe range.
- **PT100, gain 4.** The 4.42 kΩ feed produces about 0.50 mA and about 1.01 V across the 2 kΩ return. Compute `R = d / (f / R_return − (1 − s) / 2.2 MΩ)`. The second term removes bias current injected through the low sense lead. Measuring FORCE− at the board makes the result independent of force lead drops to first order. Check the return node using a separate gain-1, internal 2.048 V reference conversion. Use 0.75–1.2 V as the provisional absolute window, since an open force wire or RTD collapses the return voltage. Use the external-reference reads to check that `s` and `s+d` remain inside the expected common-mode window (start at 0.25–0.42 of EXC), and reject an implausible RTD resistance (start at 90–130 Ω), saturation or stale readings.

Run diagnostics at startup and periodically. Reject saturated and stale results in both modes. A same-side force-to-sense short or a wrong sensor with a coincident valid resistance can be electrically indistinguishable from a valid reading. Validate the fault matrix with fixture resistors and individual broken/shorted leads. At 20 SPS the two converters can run in parallel, with 10 differential samples/s per probe as the upper bound before diagnostic reads. Verify delivered rate at 20 SPS (50/60 Hz rejection) and 90 SPS with drive active before choosing a firmware schedule. [ADS1219 datasheet](https://www.ti.com/lit/ds/symlink/ads1219.pdf) · [TMUX1574 datasheet](https://www.ti.com/lit/ds/symlink/tmux1574.pdf)

## Resolution and error estimates

The NTC estimate uses `R = 10 kΩ × exp(3977 × (1/T − 1/298.15))` with T in kelvin, and uses the absolute derivative of `K × R/(R+R_bias)`. Use the actual probe curve for calibration. PT100 uses IEC 60751 Callendar–Van Dusen coefficients `A=3.9083e−3, B=−5.775e−7, C=−4.183e−12` (C below 0 °C only) and differentiates `4K × R/(6.42 kΩ + R)`. The table uses 3.3 V, ideal wiring, and nominal parts. PT100 counts are for the differential conversion before current normalization. [Vishay NTC reference](https://www.vishay.com/docs/29049/ntcle100.pdf) · [TI RTD measurement guide](https://www.ti.com/lit/an/sbaa275a/sbaa275a.pdf)

| Temperature | NTC counts/°C | NTC element power | PT100 counts/°C | PT100 element power |
| --- | ---: | ---: | ---: | ---: |
| −10 °C | 59,545 | 0.135 mW | 1,989 | 0.025 mW |
| 25 °C | 93,824 | 0.273 mW | 1,960 | 0.028 mW |
| +60 °C | 47,790 | 0.174 mW | 1,932 | 0.031 mW |

- **NTC.** The 0.1% bias resistor contributes about 0.017/0.022/0.028 °C at −10/25/+60 °C. The reference bead's ±5% R25 alone contributes about ±1.1 °C at 25 °C. A 7 mW/°C dissipation factor gives about 0.019/0.039/0.025 °C self-heating in the same order. The installed probe and its thermal coupling determine actual self-heating. Calibrate to target ±1 °C.
- **PT100.** The 0.1% return resistor contributes about ±0.25/0.28/0.32 °C at −10/25/+60 °C before calibration. ADS1219 typical gain-4 noise at 20 SPS, 1.57 µV RMS, corresponds to about 0.008 °C RMS at 25 °C. Offsets, reference normalization, switch leakage and RTD class add error. At an illustrative 2 mW/°C probe dissipation factor the table gives about 0.012/0.014/0.016 °C self-heating. Measure the installed probe dissipation factor and calibrate the reference resistance and the full path to target ±0.5 °C.

## Build

```sh
bunx tsci build rev2/sensor/sensor.tsx --pcb-png --schematic-png --3d-png --disable-parts-engine
bun test tests/rev2-sensor.test.tsx tests/rev2-sensor-routing.test.tsx
```

Before layout release, verify footprints and connector mating, probe fixture faults, noise with TEC drive enabled, both populations' leakage and calibration, and the Qwiic rise time and strip load on USB-only power.
