# Rev-2 Power module

The 78 × 70 mm Power board is a standalone schematic. `rev2/power/index.tsx` is the module entry point. The repository root still builds Rev-1. [Rev-2 architecture](../../docs/rev2/architecture.md)

```sh
bun run build --disable-parts-engine --disable-pcb --schematic-svgs --schematic-png rev2/power/index.tsx
bun test tests/rev2-power.test.tsx
ngspice -b rev2/power/screening.cir
```

## Interfaces and first population

- `J_LINK` uses the architecture's 20-pin assignment. GND_A and GND_B are distinct cable returns that both land on local GND. Populate the controller-side cable pull-ups on Control. Power supplies the separate INA226 pull-ups and the translated AP33772S I²C segment.
- AP33772S FA01 is at 0x52. The two INA226s per channel are at 0x40/0x41 and 0x42/0x43. Firmware must clear the AP's EPR capability on the SPR population and confirm the source contract before requesting drive. The independent hardware window declines input below about 13.7 V and above about 22.2 V, nominal. The fan's regulator power-good and the protected-bus range both gate the bridges.
- Fit the heartbeat supervisor and leave `JP_KEEPALIVE_BYPASS` open. Allow the heartbeat and PWM qualifiers to settle with CH_EN low before enabling. Hold DIR stable across the CH_EN rising edge and while enabled. The edge detector checks for missing pulses. Firmware enforces the 250 kHz commanded PWM and 10–90% duty window.
- Fit the local thermal cutoff and leave `JP_THERM_BYPASS` open. The external STOP and thermostat contacts or their fitted jumper complete the path on Control. `TP_LOOP_TEST` sinks the return on Power for fixture proof testing. This switch can only remove loop current from the receiver.
- Use `TP_EFUSE_SHDN` to pull the eFuse's internally biased shutdown input low for fixture reset. Keep TEC A and B floating. Place the Kelvin takeoffs directly at the shunt lands in layout. Keep the TEC lead polarity marking and four mounting sites in the layout review.
- Bare test pads and open copper solder jumpers are PCB features. [Sourcing snapshot](sourcing.csv)

## Ideal simulation

The ngspice fixture uses 20 V ideal complementary switching nodes, 22 µH on each leg with 37 mΩ DCR, 47 µF effective differential capacitance, 5 mΩ ESR, and a 2 Ω load. At 49.87%, 50.00% and 50.13% duty it gives −24.95 mA, approximately 0 mA and +24.95 mA. The zero-command differential ripple is 10.05 mV peak to peak. Closing an ideal 20 mΩ short at the connector in the separate 70% duty case gives a 222 A initial sample as the filter capacitor discharges. Verify capacitor ESL, cable impedance, and peak current with a current-limited fixture before establishing protection margins.

The model's isolated 100 µF protected bus cycles between 22.35 V and 23.05 V with the switched 150 Ω dump and a constant 2.25 W of returned energy. Simulated thresholds are fixed. Actual thresholds, the dump FET's switching and thermal behavior, and source isolation need bench validation.

Hardware is untested. The model omits switch parasitics, clamp behavior, magnetic saturation, fault response time and MOSFET SOA. PCB placement is provisional and the entry point disables routing.
