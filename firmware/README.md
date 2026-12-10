# RP2040 USB control and firmware

The board has **PD IN** for Peltier power and **PROGRAM** for configuration and firmware updates. PROGRAM can power the logic by itself; it cannot energize the Peltier without qualified PD power. This firmware requires the PCB revision with filtered FAN_TACH on GP10, INTERLOCK_OK on GP11, active-low EFUSE_FLT on GP12, DRIVER_EN_SENSE on GP13 and LOOP_TEST on GP14.

The application uses the **official Raspberry Pi Pico SDK 2.2.0** and its pinned **TinyUSB 0.18.0** submodule, running only on RP2040 core 0. A 12 MHz crystal supplies the SDK's system/USB clocks. External flash is **Winbond W25Q128JVSIQ, 16 MiB**; SDK `boot2_w25q080` uses the compatible Winbond quad command set. The PCB is routed. USB enumeration, flash programming, and converter operation await bench validation.

## Configure and start over USB

```sh
python3 -m venv .venv
.venv/bin/pip install -r host/requirements.txt
.venv/bin/python host/control.py configure 12.0 3.0
```

This sends STOP → SET → SAVE, storing the **12 V / 3.0 A** commissioning profile for the reference assembly. Connect PD, close the interlock, then send `run` once PD, the configured tach check and both probes are ready. With PD already qualified, `configure --run` saves and then sends RUN. Unplugging PROGRAM leaves an operating output running on PD.

```sh
.venv/bin/python host/control.py configure 12.0 3.0 --run
.venv/bin/python host/control.py status
.venv/bin/python host/control.py stop
.venv/bin/python host/control.py run
```

The host tool selects a single connected driver and checks its STATUS response before sending control commands. Use `--port /dev/cu.usbmodem…` or `--port COM…` before the command when needed. Any serial terminal also works with newline-terminated commands; CDC does not depend on the selected baud rate.

| Command | Behavior |
|---|---|
| `SET 12000 5500` | Set requested millivolt and milliamp ceilings atomically after STOP |
| `MODE FIXED` / `MODE TEMP` | Select fixed CC/CV or closed-loop cooling after STOP |
| `TARGET 18.25` | Set the COLD target in 0.01 °C steps. Accepts −55 to 85 °C and reports `OK TARGET CLAMPED <C>` for values outside the selected TEMP range, which defaults to 10–50 °C. Changes take effect on the next TEMP sample |
| `GAINS 300 5` | Set integer Kp (0–2000 mA/°C) and Ki (1–200 mA/(°C·s)) after STOP |
| `LIMITS …` | Edit setup limits after STOP. See [setup limit commands](#setup-limits) |
| `UNLOCK LIMITS` / `LOCK LIMITS` | Enable extended setup ranges after STOP, or relock once all values are within the default safe band |
| `SAVE` | Save the current profile while OFF and acknowledge after flash readback |
| `RUN` / `START` | Arm with the interlock closed and PD, the selected tach check, probes, readbacks and limits qualified. Commission at limited drive before allowing full output |
| `STOP` | Disable output and latch it OFF. `ERR STOP_BUS` indicates failed converter write or readback during shutdown, and `ERR STOP_FLASH` indicates failed latch readback. GPIO permission is dropped in both cases |
| `STATUS` | JSON output state, commissioning state, mode, target, gains, controller demand, electrical measurements and limits, the active `limits` object with its `unlocked` flag, saved-profile validity, fan readiness, STOP or interlock state in `stopped`, and HOT/COLD telemetry |
| `CLEAR` | Clear a transient diagnostic while OFF. With a safety latch set, returns `ERR RUN_REQUIRED` |
| `BOOT` | Disable output, then enter the built-in RP2040 USB BOOTSEL loader |

The independent settings are **2.1–15 V in 0.1 V steps** and **0.50–6.00 A in 0.05 A steps**. Invalid values, integer overflow and unsupported steps leave the settings intact. The default is **12 V / 3.0 A** and output starts OFF. At 20.0 V measured input, the nominal TEC output budget is **64.6 W** before DAC quantization, calculated as 0.85 × (4.1 A × 20.0 V − 6 W). The 4.1 A estimate is below the TPS26630 eFuse’s 4.185 A minimum limit for this board. Actual efficiency, input current and transient margin require bench measurement. [Auxiliary reserve and power budget](../docs/general-pd-driver.md#power-and-control-architecture)

The converter's programmed voltage reference times its programmed current limit fits that budget in steady state and during register updates. Commissioning and operation without a usable load sample use the selected voltage ceiling and reduce current to fit. With a valid sample, firmware estimates the loaded voltage from measured V/I with 5% headroom. It selects the highest usable 50 mA step, then caps the voltage reference at the budget divided by that current. For example, at 20 V input a 15 V / 6 A request into an effective 1.6 Ω load can use 6 A with a reference of about 10.76 V. The load estimate selects the split between the limits. Both limits independently constrain the converter.

Loss of qualified PD during an active session, USB STOP, an open interlock and protective faults latch the TEC OFF. The flash latch survives power-on, brownout and watchdog resets. Reconnecting PD or clearing a diagnostic leaves the latch in place. Every power-up requires an explicit USB `RUN` or `START`, including with a saved profile. Before RUN, wait for one second of qualified PD and fresh readings from both probes. Tach modes REQUIRED and ANY also require four healthy windows.

The latching panel **STOP** opens TEC+ in the off-board harness and opens its separate normally closed interlock contact. A nominal **70 °C** hot-side thermostat and an on-board over-temperature switch near the converter also open the interlock. A separate 70 °C thermostat in the TEC harness opens the power lead directly. An open loop clamps converter EN independently of GP2. The fan stays powered while PD remains qualified. GP11 reads HIGH for an open loop. An opening of at least 5 ms latches `INTERLOCK_OPEN`, including a qualifying pulse between polls. A shorter detected interruption also latches `INTERLOCK_OPEN` if it drops EN or resets the TPS55289 MODE register. Reclosing a latched interlock requires USB RUN.

Before each new RUN, firmware verifies OE is clear with EN asserted, drives GP14 HIGH, and checks for GP11 HIGH and GP13 LOW after 15 ms. It drops permission, returns GP14 LOW and gives GP11 15 ms to go LOW. Failure to open, clamp EN, or reclose latches `INTERLOCK_SELFTEST`. A LOW on GP12 while PD is qualified latches `INPUT_EFUSE`, including when the input voltage collapses on the same poll. GP13 reads HIGH when converter EN is high. Firmware checks this readback before granting permission, before enabling the converter and throughout the active session. A mismatch latches `DRIVER_EN_SENSE`. RUN refuses a high EN readback while permission is OFF. The panel STOP power contact operates mechanically. Both ADC channels are also checked. Output voltage near the applied reference or current near the commanded limit confirms delivery under load. The CV tolerance is the smaller of 600 mV or 20% of the reference. The minimum 50 mA and 100 mV delivery checks still apply. After 250 ms of settling, 250 ms of cumulative missing delivery with less than two seconds of healthy recovery latches `OUTPUT_LOST`. Sustained current above 150 mA or excess terminal voltage in OFF latches `OUTPUT_PRESENT`. The voltage threshold is 600 mV plus 80 mV/°C of measured HOT-to-COLD difference with both probes fresh, allowing for passive thermoelectric voltage. A new RUN waits for stored voltage to discharge below that threshold. [Thermoelectric generation reference](https://thermal.ferrotec.com/technology/thermoelectric-reference-guide/thermalRef13/)

POWER indicates logic supply, RUN indicates enabled output, and FAULT indicates a latched fault. Normal current limiting is permitted (`cc=1`). Voltage is regulated before the 10 mΩ shunt, so load voltage is approximately 10 mV lower per ampere.

RP2040 has no factory VREFINT calibration equivalent. Conversions explicitly assume **3300 mV ADC_AVDD**; LDO, filter, ADC, shunt, and divider tolerances make readings approximate. Measure ADC_AVDD and change `PD_ADC_REFERENCE_MV` if calibration is needed. Current limiting uses the converter’s analog loop. The firmware latches `LIMIT` if the voltage or current average exceeds its commanded limit in two consecutive four-sample windows. The voltage margin is 600 mV and the current margin is the greater of 175 mA or 10% of the commanded current. PD eligibility uses an approximate 18–22 V reading plus the standalone PD fault and hardware UVLO protections. PROGRAM attachment uses its ADC3 reading with **4.2 V attach / 3.8 V detach** hysteresis, so a self-powered board keeps D+ disconnected when PROGRAM VBUS is absent.

## HOT protection and COLD control

Connect **one three-wire, externally powered DS18B20 per port**, mounted to the corresponding HOT and COLD surfaces. Both probes are required in FIXED and TEMP modes. Each port uses **3V3 / DATA / GND**, following schematic pins 1 / 2 / 3. Check the connector pin numbers against the schematic. HOT uses GP8 and COLD uses GP9. The buses are independent; each has a 4.7 kΩ pull-up to 3V3. Check a probe's actual wire mapping rather than assuming cable colors. Parasite-powered two-wire probes and multiple probes on one port are unsupported. These GPIO ports can also carry other 3.3 V digital signals with application firmware changes; this firmware speaks DS18B20 only.

The driver checks presence, ROM family 0x28 and ROM CRC, external power, conversion busy/completion, and scratchpad CRC/configuration before publishing a reading. Conversion waits are scheduled for 800 ms, including setup margin above the sensor's 750 ms maximum; the application continues USB, PD, and watchdog work during that interval. Reset and data transactions are bounded GPIO operations, with interrupts masked only for individual timing-sensitive slots, at most approximately 70 µs. No sensor EEPROM is written. Nominal updates arrive about once per second. The next conversion is scheduled 20 ms after a good reading to leave more time for a retry within the two-second age limit.

STATUS reports `hot_c` / `cold_c` in Celsius, `hot_valid` / `cold_valid` as 0 or 1, `hot_age_ms` / `cold_age_ms` since the last successful sample, and `hot_status` / `cold_status`. Invalid temperatures are **null**; age is null until a successful sample exists. A previous good reading stays valid through one failed read and its retry. Two consecutive failures invalidate it immediately. Readings older than two seconds become stale even during retry. Status values include WARMUP, CONVERTING, OK, MISSING, BUS, ROM_CRC, FAMILY, PARASITE, CONVERSION, CRC, DATA, and STALE. The host tool validates these fields and prints them with the rest of the JSON.

The sensor's initial +85 °C register is withheld until a conversion is observed busy and then complete. A sensor brownout or reconnect during conversion can still yield a CRC-valid reset reading. Both modes require fresh HOT and COLD readings. An invalid or stale probe during an active session latches `HOT_SENSOR` or `COLD_SENSOR`, including at zero TEMP demand. A fresh reading above the selected HOT or COLD cutoff latches `OVERTEMP` or `COLD_OVERTEMP`. The defaults are **55 °C HOT** and **50 °C COLD**.

Every RUN starts a supervised commissioning cycle before granting normal drive. The pilot starts at up to 1.5 A within the pilot limits, profile and input budget, then uses measured output voltage × current to adjust toward the selected pilot ceilings. The defaults are 2.5 A and 15 W. A low pilot power ceiling can also reduce the initial voltage reference. By default, commissioning requires at least 10 J of measured output, a 0.75 °C HOT rise and a 1 °C increase in HOT-to-COLD separation. Profiles below 5 W nominal retain the 10 J requirement and use a 0.125 °C HOT rise and a 0.5 °C increase in separation. A warm start can remain at limited power while HOT cools. It qualifies after a fresh rise from its low point. The default timeout is 45 seconds, or 75 seconds when HOT initially exceeds COLD by more than 3 °C. TEMP waits to commission until there is demand for cooling.

During normal operation, fresh probe pairs are compared with the RUN anchor and sliding baselines up to 60 seconds old. The monitor checks for reversed temperature trends, loss of HOT separation from its session peak under comparable drive, flat probe readings close to each other at sustained high power, and a flat HOT response while COLD falls after a significant power increase. The power-step check starts at the end of the pilot. It carries history across periods of zero TEMP demand and counts only powered energy. An attached and detached probe can produce the same readings under some loads and airflow. Qualify the thermal thresholds with the assembled heatsink, probe mounts and loads.

### Configure temperature mode

```sh
.venv/bin/python host/control.py configure 12.0 3.0 --mode temp --target 18.25 --run
.venv/bin/python host/control.py target 17.50
```

Use `--mode fixed` to save a fixed CC/CV profile. Without `--mode`, `configure` retains the selected mode. The factory mode is FIXED. TEMP defaults to 20 °C, Kp 300 mA/°C, and Ki 5 mA/(°C·s). The gains are starting values for bench tuning. A live target change takes effect without a flash write. To persist it, STOP and then SAVE. FIXED latches `COLD_FLOOR` below the selected floor, which defaults to 10 °C. TEMP uses the selected target range. Condensation remains possible above 10 °C when the ambient dew point is higher.

The PI controller steps on each successful COLD conversion, roughly once per second. It limits the demand slew to 100 mA/s and limits integration at the slew and current bounds. At 0.50 A demand and above, drive uses CC/CV with the current rounded down in 50 mA steps. With a saved profile present, TEMP uses the lower of the current and saved setting for each electrical ceiling.

The TPS55289 datasheet §7.6.2 puts the current limit and its enable bit in one read/write byte, register `02h`. Firmware updates it with the enable bit set in a single-byte transaction (§7.5.6) and verifies the byte by readback. The voltage reference uses ordered `00h` then `01h` writes (§7.6.1). Live updates bound intermediate register values, reduce current before raising the reference when the budget requires it, and wait for a falling output to settle before granting more current. Any write or readback failure latches `BUS` and drops EN through the permission GPIO. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf) · [TI evaluation guide §4.4, steps 5–6](https://www.ti.com/lit/pdf/slvucf2#page=8)

For positive demand below 0.50 A, TEMP keeps the current limit at 0.50 A and tapers the voltage reference using the measured load estimate down to the first DAC step at or above 0.8 V. The minimum delivered current depends on the TEC and its temperature gradient. Zero demand disables output. STOP and faults drop permission. If converter permission was active when a fault occurred, firmware also attempts a bounded MODE_OFF write after dropping permission. TPS55289 current-sense accuracy is specified only from 2 V at ISN. Validate regulation, sensed current and short/open-load behavior on the bench below 2 V. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf)

In STATUS, `active` indicates an armed session, including zero TEMP demand with `run=0`. `commissioning=1` indicates that the RUN session is waiting for a verified thermal response. `mode`, `target_c`, `kp`, `ki`, and `limits` describe the selected profile. `drive_ma` reports the programmed current limit while OE is on, or zero while off. `demand_ma` reports TEMP demand. The legacy `duty_pct` field reports demand as a percentage of 0.50 A, capped at 100%. The RUN LED follows `run`. STOP ends the session before changing mode, ceilings, gains or setup limits, or writing flash.

The fixed **12 V fan output** is powered from qualified PD independently of TEC RUN/STOP. The default REQUIRED mode expects two pulses per revolution and checks four consecutive 500 ms windows in the **600–4400 RPM** range. With the default window, both pulse phases must last at least 1.5 ms and periods must be 6.5–52.5 ms. Pulse counts allow one edge of quantization at the floor. The pulse filter follows changes to the REQUIRED window. ANY requires recurring tach pulses with both phases at least 100 µs and a complete pulse within one second. OFF bypasses tach qualification. Loss of tach qualification in REQUIRED or ANY during an active session latches `FAN_FAULT`. STATUS reports qualification as `fan_ready`; OFF reports it as satisfied. PWM is unwired. The board specifies a continuous fan budget of **3.6 W (12 V / 0.30 A)**.

## Setup limits

Send `STOP` before editing limits or changing the lock state, including when TEMP is armed and demand is zero. Tightening the default protections works while locked. The firmware returns `ERR UNLOCK_LIMITS` for changes outside the default safe band. Send `UNLOCK LIMITS` explicitly to use the extended ranges. Edits and unlock state apply immediately in RAM. `SAVE` persists both. To relock, restore all limits to the default safe band and send `LOCK LIMITS`, then `SAVE` to persist the lock.

| Command and arguments | Default | Allowed values |
|---|---|---|
| `LIMITS HOT <cutoff>` | 55 °C | 30–85 °C |
| `LIMITS COLD <fixed_floor> <cutoff>` | 10 °C / 50 °C | Floor −55–40 °C, cutoff 15–85 °C, floor below cutoff |
| `LIMITS TEMP <min> <max>` | 10–50 °C | −55–85 °C, with min ≤ max ≤ COLD cutoff |
| `LIMITS FAN REQUIRED <min_rpm> <max_rpm>` | 600–4400 RPM | 100–12000 RPM with min < max |
| `LIMITS FAN ANY` / `LIMITS FAN OFF` | REQUIRED | ANY requires tach without an RPM window. OFF allows setups such as liquid cooling |
| `LIMITS PILOT <ma> <mw>` | 2500 mA / 15000 mW | 500–6000 mA in 50 mA steps, 1500–30000 mW |
| `LIMITS RESPONSE <hot> <gap> <low_hot> <low_gap> <joules> <timeout_s> <warm_s>` | `12 16 2 8 10 45 75` | HOT rise 1–64, separation rise 1–128, low-power values 1 through the corresponding standard rise, energy 1–100 J, timeouts 10–120 s with timeout ≤ warm timeout |
| `LIMITS DETACH <hot_drop> <gap_drop> <flat_gap> <flat_motion> <step_hot> <first_hot> <step_cold>` | `128 64 32 8 12 4 48` | HOT and gap drops 16–256, flat gap 1–128, flat motion 1–32, step HOT rise 1–64, first step HOT rise 1 through step HOT rise, step COLD drop 16–128 |

Temperatures in HOT, COLD and TEMP commands use Celsius in 0.01 °C steps. Lower the TEMP maximum first if lowering the COLD cutoff below it. Raise the COLD cutoff first to extend the TEMP range upward. A TEMP range edit clamps the current target to that range. The 30 °C HOT minimum supports low-temperature assemblies. The 85 °C upper bound is the top of the DS18B20's specified ±0.5 °C accuracy band. Choose a cutoff for the module, adhesives and heatsink. The reference assembly also has independent 70 °C hardware protection. [DS18B20 datasheet](https://www.analog.com/media/en/technical-documentation/data-sheets/ds18b20.pdf)

RESPONSE and DETACH temperature deltas use DS18B20 steps of 1/16 °C. RESPONSE sets the minimum HOT rise, widening of HOT-to-COLD separation, delivered energy and the maximum wait during commissioning. DETACH sets the powered monitor's HOT/separation drop, flat-reading bands and the rise/drop thresholds used after a power step. Near the starting temperature the monitor also checks for half of the selected HOT drop. A shorter pilot timeout, larger commissioning signals, smaller detachment drops, wider flat bands, greater step HOT rise or smaller step COLD drop fit within the locked band. The other locked settings permit lower overtemperature cutoffs and pilot ceilings, a higher FIXED floor, and narrower TEMP and REQUIRED fan ranges within their defaults.

STATUS reports these values in `limits`. Fields ending in `_cc` use hundredths of a degree Celsius. RESPONSE and DETACH telemetry use the same units as their commands. `saved` means a valid flash profile exists. Uncommitted edits are reflected in STATUS.

The input budget and electrical ceilings, PD qualification, interlock proof test, delivery and short/open detection, and probe staleness policy apply in every setup. The hardware interlock independently clamps converter EN.

```sh
.venv/bin/python host/control.py stop
.venv/bin/python host/control.py unlock-limits
.venv/bin/python host/control.py limits fan any
.venv/bin/python host/control.py limits cold -2 50
.venv/bin/python host/control.py save
.venv/bin/python host/control.py status
```

The legacy `ALLOW-SUBAMBIENT ON` command sets the FIXED floor to −55 °C and requires an unlocked profile. `OFF` restores 10 °C. The host's `configure --allow-subambient on/off` option still sends this command and saves the profile.

## Saved profile and flash safety

SAVE writes a CRC32-checked 72-byte v4 record to the final **4 KiB sector**, offset `0x00FFF000` / XIP address `0x10FFF000`. It stores electrical limits, mode, target, gains, setup limits and lock state. V1 records load in FIXED mode with the default target and gains. Valid v2 and v3 targets clamp to the default 10–50 °C range. Legacy records use the default setup limits. A saved v3 subambient opt-in migrates to a −55 °C FIXED floor and an unlocked profile. Migration occurs on read and the next SAVE writes v4. Runtime JEDEC identification requires **EF 40 18** before loading or saving a profile or enabling output.

The two preceding sectors hold the safety journal. Records append one 256-byte page at a time, skip identical states and preserve the newest record while erasing the other sector at rollover. Before asserting converter permission, firmware verifies a restart inhibit in the journal. If power fails before a STOP or fault reason finishes writing, the next boot can report `RESET_OR_PROTECTION`. A successful RUN clears the runtime latch and leaves this reboot inhibit in place.

Permission is LOW during writes. Core 1 stays idle, and core 0 masks interrupts while the SDK's RAM-resident flash routines suspend XIP. The application refreshes the 500 ms watchdog around erase/program and verifies readback before acknowledging a save or granting permission. After a write it restarts tach sampling to exclude the interrupt blackout. The next full window revalidates prior fan qualification, with up to one second allowed for a fresh ANY-mode pulse. Native tests inject synthetic ADC, switch, EN, tach, temperature and flash signals. Bench verification is pending for the revised PCB, sensor response, tach timing, output discharge, power cuts and thermal behavior.

## Build

A GNU Arm Embedded toolchain providing `arm-none-eabi-gcc` is required. The verified build uses GCC 12.3.1 and CMake 3.31.6. Put the compiler on PATH or pass `-DPICO_TOOLCHAIN_PATH=/path/to/toolchain` to CMake. SDK dependencies stay outside the tracked repository:

```sh
git clone --depth 1 --branch 2.2.0 https://github.com/raspberrypi/pico-sdk.git ../../pico-sdk
git -C ../../pico-sdk submodule update --init --depth 1 lib/tinyusb
.venv/bin/pip install -r requirements.txt
.venv/bin/cmake -S . -B build -DPICO_SDK_PATH="$(pwd)/../../pico-sdk"
.venv/bin/cmake --build build -j
```

The pinned SDK commit is `a1438dff1d38bd9c65dbd693f0e5db4b9ae91779`; TinyUSB is `86ad6e56c1700e85f1c5678607a762cfe3aa2f47`. The SDK fetches its official picotool when needed for UF2 generation. Outputs are **`build/general_pd.uf2`**, `general_pd.bin`, and `general_pd.elf`. The linker derives from the official SDK map and limits application flash to `0x00FFD000` bytes, leaving three sectors for the safety journal and profile.

Native checks:

```sh
mkdir -p build/native
cc -std=c11 -Wall -Wextra -Werror -Iinclude src/policy.c src/command.c test/policy_test.c -o build/native/policy-test
build/native/policy-test
cc -std=c11 -Wall -Wextra -Werror -Iinclude src/policy.c src/profile.c src/session.c test/profile_session_test.c -o build/native/profile-session-test
build/native/profile-session-test
cc -std=c11 -Wall -Wextra -Werror -Iinclude src/temperature.c test/temperature_test.c -o build/native/temperature-test
build/native/temperature-test
sh test/run-safety-tests.sh
python3 -m unittest discover -s host -p 'test_*.py'
python3 test/check_uf2.py build/general_pd.uf2
```

## USB programming and recovery

A blank RP2040/flash combination enters its ROM USB loader. Connect PROGRAM and copy **`general_pd.uf2`** onto the **RPI-RP2** USB drive. The ROM verifies/programs the UF2 and restarts the application. Later, `.venv/bin/python host/control.py boot` disables the converter and re-enters the same loader. Copy an updated UF2 to the drive. The generated UF2 preserves the reserved journal and profile sectors. A full flash erase removes both the latch and the settings.

If the application cannot respond, short the **BOOTSEL** test pad to **GND** while releasing **MCU_RUN** reset or powering PROGRAM. This holds QSPI chip-select LOW through its 1k isolation resistor at reset. Release BOOTSEL when RPI-RP2 appears. SWDIO, SWCLK, MCU_RUN, 3V3-reference, and GND pads also support a Raspberry Pi Debug Probe or compatible SWD probe. Recovery pads are fitted copper features rather than buttons.

BOOT acknowledges over CDC, keeps GPIO2 permission LOW, disables the application watchdog, and calls the official `reset_usb_boot(0, 0)` ROM API. Activity mask 0 permits no ROM activity GPIO, so programming cannot toggle output permission. Scratch 0/1 are reserved for ROM USB arguments and scratch 4–7 for SDK/ROM reboot conventions; scratch 2 can retain a fault reason across watchdog resets. At boot, firmware migrates retained fault and older STOP scratch records to flash. A watchdog reset without a fault reason reports `RESET_OR_PROTECTION`. A successful explicit RUN is required to re-arm after a latch or a reset during operation.

## GPIO contract

The build's custom board header is `include/general_pd_rp2040.h`.

| Signal | RP2040 GPIO / physical pin |
|---|---|
| Output permission: HIGH grants, LOW/reset/Hi-Z disables | GP2 / 4 |
| Driver SC/OVP active LOW; PD fault active HIGH | GP3 / 5; GP4 / 6 |
| RUN / FAULT LEDs, active HIGH | GP6 / 8; GP7 / 9 |
| HOT / COLD 1-Wire DATA | GP8 / 11; GP9 / 12 |
| FAN_TACH, open collector with 22 kΩ board pull-up to 3V3 | GP10 / 13 |
| INTERLOCK_OK sense, LOW closed / HIGH open, pulled up | GP11 / 14 |
| I2C0 SDA / SCL, converter address 0x75 | GP0 / 2; GP1 / 3 |
| Current ADC0, nominal 0.2 V/A | GP26 / 38 |
| Output ADC1, divider 100k/13k | GP27 / 39 |
| Qualified PD input ADC2, divider 150k/22k | GP28 / 40 |
| PROGRAM VBUS ADC3, divider 15k/20k | GP29 / 41 |
| USB DM / DP via 27 Ω | Dedicated pins 46 / 47 |
| SWCLK / SWDIO / MCU_RUN | Pins 24 / 25 / 26 |
| BOOTSEL through 1 kΩ | QSPI_SS, pin 56 |

RUN first resets converter EN, verifies PD, fan, interlock and probe readiness, releases EN with reset OE=0, writes and reads back every voltage/current/protection register, and rechecks PD, fan, interlock and probe readiness. FIXED sets OE=1 at startup. TEMP sets OE=1 when cooling is requested. Any ADC conversion error or protective fault drives permission LOW. USB detach does not change PD operation.

Primary references: [official Pico SDK 2.2.0](https://github.com/raspberrypi/pico-sdk/tree/2.2.0), [RP2040 datasheet](https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf), [official hardware design guide](https://datasheets.raspberrypi.com/rp2040/hardware-design-with-rp2040.pdf), [ROM USB and scratch-register source](https://github.com/raspberrypi/pico-bootrom-rp2040/blob/ef22cd8ede5bc007f81d7f2416b48db90f313434/bootrom/bootrom_main.c), [watchdog source](https://github.com/raspberrypi/pico-sdk/blob/2.2.0/src/rp2_common/hardware_watchdog/watchdog.c), [TI converter datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf), [Analog Devices DS18B20 datasheet](https://www.analog.com/media/en/technical-documentation/data-sheets/ds18b20.pdf). USB uses a development VID/PID. The firmware implements fixed-polarity voltage and current regulation with both probe cutoffs and fan supervision.
