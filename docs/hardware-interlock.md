# STOP and thermal interlock

Use the hardware revision with firmware that implements the active-high open-loop input on GP11, EN readback on GP13 and filtered fan tach on GP10. [Firmware PR #59](https://github.com/0hmX/usb-c-peltier-board/pull/59)

| Connection | Harness | Normal state |
| --- | --- | --- |
| J_STOP pins 1 and 2 | Albright ED125A-27 latching mushroom. Use pole B, the isolated NC auxiliary contact. | Closed with the actuator released |
| J_THERMO pins 1 and 2 | Sensata/Airpax 67L070, 70 °C nominal, gold contact, open on temperature rise. | Closed below its trip temperature |
| Both PCB headers | Two JST XHP-2 housings with SXH-001T-P0.6 contacts for 22–28 AWG wire. Tag each cable at both ends. | Both harnesses installed |

The board sends current from LOGIC_5V through 680 Ω, J_STOP, J_THERMO, the 1 kΩ receiver resistor and Q_THERM_SERIES to Q_LOOP_OK. No exposed loop pin connects directly to ground. An open contact, loss of LOGIC_5V or a ground short on any one loop conductor removes receiver base current, and the powered EN clamp defaults to the tripped state. The three exposed loop nets have ground-referenced ESD shunts.

The TMP709 senses temperature near the converter. Its 30 kΩ set resistor gives a nominal trip near 79 °C with 10 °C hysteresis. The active-low overtemperature output turns off Q_THERM_SERIES, removing receiver current. The permission trace runs inboard on inner1 before a 1 kΩ / 10 nF low-pass filter in the gate branch. The gate pull-down removes permission if the route opens. The BAT54C isolates the GP11 sense branch from the qualified-PD-powered EN clamp.

With any of the three series elements open, Q_INTERLOCK_KILL pulls TPS55289 EN low regardless of GP2. GP11 reads high through its 10 kΩ pull-up. A 100 nF capacitor on the GP11 side of the 1 kΩ sense resistor filters contact glitches (1 ms nominal rising time constant). The hardware clamp acts through its separate diode junction. With all series elements closed, GP11 reads low and the original MCU and PD clamps still control permission. The fan runs on qualified PD during STOP. The thermostat resets when cooled and the mushroom stays latched until pulled. After closing the interlock contacts, send explicit USB RUN to re-arm a tripped session.

Bolt the 67L070 mounting tab to a flat hot-side heat spreader close to the TEC. Fill surface irregularities with a thin layer of thermal compound. The selected part opens at 65–75 °C and has a nominal 50 °C reset. Insulate and strain-relieve both terminals. Mount the mushroom on the enclosure panel where the operator can reach it without reaching around any cables, fan or hot surface. [STOP and 8 A DC power thermostat harness](enclosure.md#stop-and-thermostat-harness) · [Sensata thermostat data and mounting drawing](https://www.sensata.com/sites/default/files/a/sensata-6700%20series-subminiature%20bimetal%20disc%20thermostat-datasheet.pdf)

A 2.2 kΩ base-emitter resistor on Q_LOOP_OK keeps the open loop from responding to small leakage currents. The 10 kΩ GPIO11 pull-up sits on the diode side of the 1 kΩ sense resistor. Configure GPIO11 without an internal pull; the external resistor defines the open level and avoids a closed-loop drop across the sense resistor.

Pole A of the mushroom and the separate 70 °C power thermostat open TEC+ in the harness. A series Y2F thermal link permanently opens TEC+ if the power thermostat fails closed and the thermal link reaches its own trip temperature. The ADCs measure on the board side of both contacts. The TLV3012B compares the actual TPS55289 EN node with a nominal 0.877 V threshold derived from its 1.242 V reference through a 100 kΩ / 240 kΩ divider and drives GP13 at 3.3 V logic levels. A 100 kΩ input resistor isolates the existing EN divider from sense-input faults. GPIO12 is unconnected. Use J_TEC only with a passive TEC harness. Disconnect both USB sources for service because STOP opens the harness downstream of the board’s J_TEC terminals. [Comparator datasheet](https://www.ti.com/lit/ds/symlink/tlv3012.pdf)

FAN pin 3 drives a diode-isolated connector-side pull-up, an ESD shunt and a 10 kΩ / 10 nF filter. The MMBT3904 presents a separate 3.3 V open-collector signal to GP10. It inverts the waveform and preserves the number of pulses per revolution. A steady 12 V on the connector-side tach holds the transistor on and the MCU input low.

Before operating the assembly, measure EN, GP11, GP13 and TEC current when pressing STOP, unplugging either harness and heating each thermostat through its trip. Short each exposed loop net to ground in turn and verify EN goes low. Repeat with GP2 held high, then verify cooling or releasing STOP alone leaves the firmware latched. Check tach levels and pulse width with the selected fan, a stationary fan and a current-limited 12 V pull-up. Verify temperature thresholds, ESD response and fan cooldown on hardware.
