# Rev-2 Power module

The 94 × 84 mm Power board has its own schematic and PCB entry point. `rev2/power/index.tsx` is the module entry point. The repository root still builds Rev-1. [Rev-2 architecture](../../docs/rev2/architecture.md)

```sh
bun run build --disable-parts-engine --schematic-svgs --schematic-png rev2/power/index.tsx
bun test tests/rev2-power.test.tsx tests/rev2-power-routing.test.tsx
ngspice -b rev2/power/screening.cir
```

## Interfaces and first population

- `J_LINK` uses the architecture's 20-pin assignment. GND_A and GND_B are distinct cable returns that both land on local GND. Populate the controller-side cable pull-ups on Control. Power supplies the separate INA226 pull-ups and the translated AP33772S I²C segment.
- AP33772S FA01 is at 0x52. The two INA226s per channel are at 0x40/0x41 and 0x42/0x43. Firmware must clear the AP's EPR capability on the SPR population and confirm the source contract before requesting drive. The independent hardware window declines input below about 13.7 V and above about 22.2 V, nominal. The fan's regulator power-good and the protected-bus range both gate the bridges.
- Fit the heartbeat supervisor and leave `JP_KEEPALIVE_BYPASS` open. Allow the heartbeat to settle and verify stable PWM with CH_EN low before enabling. Hold DIR stable across the CH_EN rising edge and while enabled. Each channel has an independent hardware pulse-loss detector. The RP2040 owns the startup qualification interval, the 250 kHz command and the 10–90% duty window. A single PWM edge can assert the hardware detector until its timeout, so validate early-EN and stray-edge behavior during commissioning.
- Fit the local thermal cutoff and leave `JP_THERM_BYPASS` open. The external STOP and thermostat contacts or their fitted jumper complete the path on Control. `TP_LOOP_TEST` sinks the return on Power for fixture proof testing. This switch can only remove loop current from the receiver.
- Use `TP_EFUSE_SHDN` to pull the eFuse's internally biased shutdown input low for fixture reset. Keep TEC A and B floating. Use the A/B markings next to each TEC connector.
- Bare test pads and open copper solder jumpers are PCB features. [Sourcing snapshot](sourcing.csv)

## PCB design basis

Use the Rev-1 JLC041621-7628 stack, nominal 1.6 mm, with 70 µm outer and 30 µm inner copper. Keep inner1 as local GND. The 94 × 84 mm outline leaves room for the four bridge inductor and FET groups, power copper, and two-sided placement. The USB-C insertion face lies on the left edge. The TEC and fan connectors mate vertically near the top or bottom edge, and the vertical JST link faces the Control side of the panel. The four M3 sites use Ø3.2 mm NPTH and Ø7.5 mm copper keepouts on all layers. [Rev-1 fabrication basis](../../docs/pcb-fabrication.md)

At a 10 °C trace rise, use the IPC-2221 screen `A = (I / (k × 10^0.44))^(1/0.725)` in square mils and divide by finished copper thickness in mils. Use `k = 0.048` on outer layers and `0.024` on inner layers. The IPC-2152 universal chart provides a conservative comparison. Its result depends on stack, neighboring copper and heat removal. [TI TIDUCS7, equation 7](https://www.ti.com/lit/pdf/tiducs7) · [IPC-2152, figure 5-1 and application basis](https://www.ipc.org/system/files/technical_resource/E7%26S22_03.pdf)

| Current | 70 µm outer copper | 30 µm inner copper |
| ---: | ---: | ---: |
| 5 A input | 1.38 mm | 8.39 mm |
| 6 A TEC lead | 1.78 mm | 10.79 mm |
| 8 A switch-path screen | 2.64 mm | 16.05 mm |

Target 3 mm on the continuous top power paths and keep package necks short. An 8 A screen provides room for converter ripple. Confirm RMS and peak currents, temperatures at 50 °C inlet with the intended airflow, and the fabricator's finished copper and POFV process before release.

The 3 mm top corridors carry the qualified bus and the main TEC paths. The bridge ceramic feeds the high-side drain locally. The low-side source lands return to the ceramic ground land and a four-via bank into inner1. The short switch-node path joins the high-side source fingers to the low-side drain and the inductor input. Filtered output A reaches the shunt before the connector. Its Kelvin taps leave the inner edges of the shunt lands and connect through the schematic's two 0 Ω links.

The attach rail uses a 3 mm bottom trunk and two banks of nine Ø0.30/0.60 mm through vias. Equal sharing would put about 0.56 A on each via at 5 A. The short connector and eFuse land escapes remain narrower than the uniform-trace calculations. Measure these transitions under load. [TI via-current screen, table 3-1](https://www.ti.com/lit/pdf/slva959b)

The 83 drill sites named `POFV_*` in `routing-data.json` are the FET and eFuse thermal arrays. Specify epoxy fill, planarization and copper caps for those sites. The low-side FET drain arrays terminate locally on the switching nets. Keep their bottom spreading copper small and confirm the effect on switch-node capacitance and emissions. The remaining vias use solder-mask tenting on both sides. [Rev-1 POFV fabrication basis](../../docs/pcb-fabrication.md#manufacturing-rules)

The draft includes saved power and signal copper and a solid inner1 ground plane. Split inner2 pours serve LOGIC_3V3, AUX_5V, BIAS_12V and the low-current VBUS_QUAL takeoffs. The physical copper check reports 124 incompletely routed nets. The [routing report](routing-status.md) lists these nets and shows the unresolved pad escapes. Finish routing before fabrication. The root build and Rev-1 tests still use the original board.

## Ideal simulation

The ngspice fixture uses 20 V ideal complementary switching nodes, 22 µH on each leg with 37 mΩ DCR, 47 µF effective differential capacitance, 5 mΩ ESR, and a 2 Ω load. At 49.87%, 50.00% and 50.13% duty it gives −24.95 mA, approximately 0 mA and +24.95 mA. The zero-command differential ripple is 10.05 mV peak to peak. Closing an ideal 20 mΩ short at the connector in the separate 70% duty case gives a 222 A initial sample as the filter capacitor discharges. Verify capacitor ESL, cable impedance, and peak current with a current-limited fixture before establishing protection margins.

The model's isolated 100 µF protected bus cycles between 22.35 V and 23.05 V with the switched 150 Ω dump and a constant 2.25 W of returned energy. Simulated thresholds are fixed. Actual thresholds, the dump FET's switching and thermal behavior, and source isolation need bench validation.

Hardware is untested. The model omits switch parasitics, clamp behavior, magnetic saturation, fault response time and MOSFET SOA.
