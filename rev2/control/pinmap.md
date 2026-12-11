# Rev‑2 Control GPIO map

| RP2040 GPIO | Package pin | Signal | Peripheral / direction |
| --- | ---: | --- | --- |
| GP0 | 2 | PWR_SDA | I²C0 SDA, bidirectional |
| GP1 | 3 | PWR_SCL | I²C0 SCL, bidirectional |
| GP2 | 4 | CH1_PWM | PWM slice 1A, out |
| GP3 | 5 | CH1_DIR | Out, change with CH1 disabled |
| GP4 | 6 | CH1_EN | Out, active high |
| GP5 | 7 | CH1_FAULT_N | In, active low |
| GP6 | 8 | LED_RUN | Out, active high |
| GP7 | 9 | LED_FAULT | Out, active high |
| GP8 | 11 | CH2_PWM | PWM slice 4A, out |
| GP9 | 12 | CH2_DIR | Out, change with CH2 disabled |
| GP10 | 13 | CH2_EN | Out, active high |
| GP11 | 14 | CH2_FAULT_N | In, active low |
| GP12 | 15 | FAN_PWM | PWM slice 6A, out |
| GP14 | 17 | LOOP_TEST | Out, high sinks the current-limited send |
| GP15 | 18 | FAN_TACH_N | In, GPIO edge capture or PWM slice 7B |
| GP16 | 27 | KEEPALIVE | Out, supervisor toggles at ~100 Hz |
| GP17 | 28 | LINK_PRESENT_N | In, low when the Power strap is present |
| GP18 | 29 | QWIIC_SDA | I²C1 SDA, bidirectional |
| GP19 | 30 | QWIIC_SCL | I²C1 SCL, bidirectional |
| GP20 | 31 | INTERLOCK_OK_N | In, low confirms receiver current |
| GP21 | 32 | PROGRAM_PRESENT_N | In, low with protected USB VBUS present |
| — | — | LED_POWER | Yellow, driven by 3.3 V |
| GP13, GP22–GP29 | 16, 34–41 | Spare | Intentional NC |

At 125 MHz, use divider 1 and wrap 499 in edge-aligned mode for each 250 kHz bridge output. The bridge PWM channels occupy separate slices, which also gives the 25 kHz fan output and the tach capture independent timing. For locked-antiphase drive, Power generates the complementary commands and deadtime locally. Keep DIR fixed during signed regulation and cross 50% duty to change the command sign. Toggle KEEPALIVE from the supervisor so a stalled task stops refreshing the hardware supervisor.

I²C0 and I²C1 use different GPIO mux functions and start at 100 kHz. USB uses dedicated package pins 46–47. The Winbond flash uses dedicated QSPI pins 51–56, including BOOTSEL through 1 kΩ on the QSPI CS line. SWD uses package pins 24–25 and reset uses RUN on pin 26. See the [RP2040 datasheet](https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf) for package and peripheral mux tables.

The cable assignments follow the [architecture contract](../../docs/rev2/architecture.md#power-to-control-cable). The two return pins share Control ground. With both EN commands low, confirm INTERLOCK_OK_N low, assert LOOP_TEST and observe it go high, then release LOOP_TEST and confirm it returns low. A removable shorting plug is fitted to each JST XH header when the external STOP and thermostat contacts are absent. Install each NC contact in place of its corresponding plug. Both solder bypasses start open.
