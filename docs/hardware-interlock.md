# STOP and hot-side thermostat

Use the hardware revision with firmware that implements the active-high open-loop input on GP11 and filtered fan tach on GP10. The corresponding firmware changes are in [firmware PR #41](https://github.com/0hmX/usb-c-peltier-board/pull/41).

| Connection | Harness | Normal state |
| --- | --- | --- |
| J_STOP pins 1 and 2 | IDEC XA1E-BV304-R red twist-reset mushroom, LCSC C3620172. Use one NC contact pair. | Closed with the actuator released |
| J_THERMO pins 1 and 2 | Sensata/Airpax 67L070, 70 °C nominal, gold contact, open on temperature rise. | Closed below its trip temperature |
| Both PCB headers | Two JST XHP-2 housings with SXH-001T-P0.6 contacts for 22–28 AWG wire. Tag each cable at both ends. | Both harnesses installed |

The board connects J_STOP pin 2 to J_THERMO pin 1. J_THERMO pin 2 returns to GND. The two NC contacts must both close to pull down the loop. The 680 Ω resistor supplies roughly 7 mA wetting current from the 5 V logic rail. Both exposed loop conductors have ground-referenced ESD protection at the headers. The BAT54C separates the GP11 sense path from the qualified-PD-powered enable clamp.

With either contact open, Q_INTERLOCK_KILL pulls TPS55289 EN low regardless of GP2. GP11 reads high through its 10 kΩ pull-up. A 100 nF capacitor on the GP11 side of the 1 kΩ sense resistor filters contact glitches (1 ms nominal rising time constant). The hardware clamp acts through its separate diode junction. With both contacts closed, GP11 reads low and the original MCU and PD clamps still control permission. The fan runs on qualified PD during STOP. The thermostat resets when cooled and the mushroom stays latched until twisted. After closing both contacts, send explicit USB RUN to re-arm a tripped session.

Bolt the 67L070 mounting tab to a flat hot-side heat spreader close to the TEC. Fill surface irregularities with a thin layer of thermal compound. The selected part opens at 65–75 °C and has a nominal 50 °C reset. Insulate and strain-relieve both terminals. Mount the mushroom on the enclosure panel where the operator can reach it without reaching around any cables, fan or hot surface. [IDEC switch](https://www.lcsc.com/product-detail/C3620172.html) · [Sensata thermostat data and mounting drawing](https://www.sensata.com/sites/default/files/a/sensata-6700%20series-subminiature%20bimetal%20disc%20thermostat-datasheet.pdf)

FAN pin 3 drives a diode-isolated connector-side pull-up, an ESD shunt and a 10 kΩ / 10 nF filter. The MOSFET presents a separate 3.3 V open-drain signal to GP10. It inverts the waveform and preserves the number of pulses per revolution. A steady 12 V on the connector-side tach holds the gate high and the MCU input low.

Before operating the assembly, measure EN and GP11 when pressing STOP, unplugging either harness and heating the clamped thermostat through its trip. Repeat with GP2 held high, then verify cooling or releasing STOP alone leaves the firmware latched. Check tach levels and pulse width with the selected fan, a stationary fan and a current-limited 12 V pull-up. Verify temperature thresholds, ESD response and fan cooldown on hardware.
