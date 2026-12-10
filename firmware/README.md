# RP2040 USB control and firmware

The board has **PD IN** for Peltier power and **PROGRAM** for configuration and firmware updates. PROGRAM can power the logic by itself; it cannot energize the Peltier without qualified PD power. This firmware requires the PCB revision with filtered FAN_TACH on GP10, INTERLOCK_OK on GP11, active-low EFUSE_FLT on GP12, DRIVER_EN_SENSE on GP13 and LOOP_TEST on GP14.

The application uses the **official Raspberry Pi Pico SDK 2.2.0** and its pinned **TinyUSB 0.18.0** submodule. A 12 MHz crystal supplies the SDK's system/USB clocks. External flash is **Winbond W25Q128JVSIQ, 16 MiB**; SDK `boot2_w25q080` uses the compatible Winbond quad command set. The PCB is routed. USB enumeration, flash programming, and converter operation await bench validation.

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
| `TARGET 18.25` | Set the COLD target in 0.01 °C steps. Accepts −55 to 125 °C and reports `OK TARGET CLAMPED <C>` for values outside the selected TEMP range, which defaults to 10–50 °C. Changes take effect on the next TEMP sample |
| `GAINS 300 5` | Set integer Kp and Ki after STOP. The locked ranges are 0–2000 mA/°C and 1–200 mA/(°C·s) |
| `LIMITS …` | Edit setup limits after STOP. See [setup limit commands](#setup-limits) |
| `UNLOCK LIMITS` / `LOCK LIMITS` | Enable extended setup ranges after STOP, or relock once all values are within the default safe band |
| `SAVE` | Save the current profile while OFF and acknowledge after flash readback |
| `RUN` / `START` | Arm with the interlock closed and PD, the selected tach check, probes, readbacks and limits qualified. Commission at limited drive before allowing full output |
| `STOP` | Disable output and latch it OFF. `ERR STOP_BUS` indicates failed converter write or readback during shutdown, and `ERR STOP_FLASH` indicates failed latch readback. GPIO permission is dropped in both cases |
| `STATUS` | JSON output state, commissioning state, mode, target, gains, controller demand, electrical measurements and limits, `limits`, `checks`, `overrides`, saved-profile validity, fan readiness, STOP or interlock state in `stopped`, and HOT/COLD telemetry |
| `CLEAR` | Clear a transient diagnostic while OFF. With a safety latch set, returns `ERR RUN_REQUIRED` |
| `BOOT` | Disable output, then enter the built-in RP2040 USB BOOTSEL loader |

While locked, `SET` accepts **2.1–15 V in 0.1 V steps** and **0.50–6.00 A in 0.05 A steps**. After `UNLOCK LIMITS`, it accepts integer millivolts and milliamperes through 65535 and clamps to the TPS55289 range. REF covers **802–15965 mV** nominal with internal feedback ratio 0.0752. The 10 mΩ shunt gives **0–6350 mA** in 50 mA ILIM steps. The firmware rounds down to the DAC step within those bounds. Inspect `set_mv` and `limit_ma` in STATUS for the stored ceilings. At very low current or with an unloaded output, the default delivery check can trip. [TPS55289 datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf)

The default is **12 V / 3.0 A** and output starts OFF. With the default budget at 20.0 V measured input, the nominal TEC output budget is **64.6 W** before DAC quantization, calculated as 0.85 × (4.1 A × 20.0 V − 6 W). The 4.1 A estimate is below the TPS26630 eFuse’s 4.185 A minimum limit for this board. Actual efficiency, input current and transient margin require bench measurement. [Auxiliary reserve and power budget](../docs/general-pd-driver.md#power-and-control-architecture)

With the budget enabled, the converter's programmed voltage reference times its programmed current limit fits the selected budget in steady state and during register updates. Commissioning and operation without a usable load sample use the selected voltage ceiling and reduce current to fit. With a valid sample, firmware estimates the loaded voltage from measured V/I with 5% headroom. It selects the highest usable 50 mA step, then caps the voltage reference at the budget divided by that current. For example, at 20 V input a 15 V / 6 A request into an effective 1.6 Ω load can use 6 A with a reference of about 10.76 V. The load estimate selects the split between the limits. Both limits independently constrain the converter.

Loss of qualified PD during an active session, USB STOP, an open interlock and protective faults latch the TEC OFF. The flash latch survives power-on, brownout and watchdog resets. Reconnecting PD or clearing a diagnostic leaves the latch in place. The default profile requires a USB `RUN` or `START` command or a `pd_user_start()` request after power-up. With the default checks enabled, wait for one second of qualified PD and fresh readings from both probes before RUN. Tach modes REQUIRED and ANY also require four healthy windows.

The latching panel **STOP** opens TEC+ in the off-board harness and opens its separate normally closed interlock contact. A nominal **70 °C** hot-side thermostat and an on-board over-temperature switch near the converter also open the interlock. A separate 70 °C thermostat in the TEC harness opens the power lead directly. An open loop clamps converter EN independently of GP2. The fan stays powered while PD remains qualified. GP11 reads HIGH for an open loop. An opening of at least 5 ms latches `INTERLOCK_OPEN`, including a qualifying pulse between polls. A shorter detected interruption also latches `INTERLOCK_OPEN` if it drops EN or resets the TPS55289 MODE register. Reclosing a latched interlock requires a new RUN request.

With the default proof test enabled, each new RUN verifies OE is clear with EN asserted, drives GP14 HIGH, and checks for GP11 HIGH and GP13 LOW after 15 ms. It drops permission, returns GP14 LOW and gives GP11 15 ms to go LOW. Failure to open, clamp EN, or reclose latches `INTERLOCK_SELFTEST`. A LOW on GP12 while PD is qualified latches `INPUT_EFUSE`, including when the input voltage collapses on the same poll. GP13 reads HIGH when converter EN is high. Firmware checks this readback before granting permission, before enabling the converter and throughout the active session. A mismatch latches `DRIVER_EN_SENSE`. RUN refuses a high EN readback while permission is OFF. The panel STOP power contact operates mechanically. Both ADC channels are also checked. Output voltage near the applied reference or current near the commanded limit confirms delivery under load. The CV tolerance is the smaller of 600 mV or 20% of the reference. The minimum 50 mA and 100 mV delivery checks still apply. After 250 ms of settling, 250 ms of cumulative missing delivery with less than two seconds of healthy recovery latches `OUTPUT_LOST`. Sustained current above 150 mA or excess terminal voltage in OFF latches `OUTPUT_PRESENT`. The voltage threshold is 600 mV plus 80 mV/°C of measured HOT-to-COLD difference with both probes fresh, allowing for passive thermoelectric voltage. A new RUN waits for stored voltage to discharge below that threshold. [Thermoelectric generation reference](https://thermal.ferrotec.com/technology/thermoelectric-reference-guide/thermalRef13/)

POWER indicates logic supply, RUN indicates enabled output, and FAULT indicates a latched fault. Normal current limiting is permitted (`cc=1`). Voltage is regulated before the 10 mΩ shunt, so load voltage is approximately 10 mV lower per ampere.

RP2040 has no factory VREFINT calibration equivalent. Conversions explicitly assume **3300 mV ADC_AVDD**; LDO, filter, ADC, shunt, and divider tolerances make readings approximate. Measure ADC_AVDD and change `PD_ADC_REFERENCE_MV` if calibration is needed. Current limiting uses the converter’s analog loop. The firmware latches `LIMIT` if the voltage or current average exceeds its commanded limit in two consecutive four-sample windows. The voltage margin is 600 mV and the current margin is the greater of 175 mA or 10% of the commanded current. The default PD eligibility check uses an approximate 18–22 V reading and the standalone PD fault signal. Hardware PD qualification and UVLO also control EN. PROGRAM attachment uses its ADC3 reading with **4.2 V attach / 3.8 V detach** hysteresis, so a self-powered board keeps D+ disconnected when PROGRAM VBUS is absent.

## HOT protection and COLD control

Connect **one three-wire, externally powered DS18B20 per port**, mounted to the corresponding HOT and COLD surfaces. By default, both modes require both probes. Each port uses **3V3 / DATA / GND**, following schematic pins 1 / 2 / 3. Check the connector pin numbers against the schematic. HOT uses GP8 and COLD uses GP9. The buses are independent; each has a 4.7 kΩ pull-up to 3V3. Check a probe's actual wire mapping rather than assuming cable colors. Parasite-powered two-wire probes and multiple probes on one port are unsupported. These GPIO ports can also carry other 3.3 V digital signals with application firmware changes; this firmware speaks DS18B20 only.

The driver checks presence, ROM family 0x28 and ROM CRC, external power, conversion busy/completion, and scratchpad CRC/configuration before publishing a reading. Conversion waits are scheduled for 800 ms, including setup margin above the sensor's 750 ms maximum; the application continues USB, PD, and watchdog work during that interval. Reset and data transactions are bounded GPIO operations, with interrupts masked only for individual timing-sensitive slots, at most approximately 70 µs. No sensor EEPROM is written. Nominal updates arrive about once per second. The next conversion is scheduled 20 ms after a good reading to leave more time for a retry within the two-second age limit.

STATUS reports `hot_c` / `cold_c` in Celsius, `hot_valid` / `cold_valid` as 0 or 1, `hot_age_ms` / `cold_age_ms` since the last successful sample, and `hot_status` / `cold_status`. Invalid temperatures are **null**; age is null until a successful sample exists. With the default probe limits, a previous good reading stays valid through one failed read and its retry. Two consecutive failures or an age above two seconds invalidate it. Status values include WARMUP, CONVERTING, OK, MISSING, BUS, ROM_CRC, FAMILY, PARASITE, CONVERSION, CRC, DATA, and STALE. The host tool validates these fields and prints them with the rest of the JSON.

The sensor's initial +85 °C register is withheld until a conversion is observed busy and then complete. A sensor brownout or reconnect during conversion can still yield a CRC-valid reset reading. With probe supervision enabled, an invalid or stale probe during an active session latches `HOT_SENSOR` or `COLD_SENSOR`, including at zero TEMP demand. A fresh reading above the selected HOT or COLD cutoff latches `OVERTEMP` or `COLD_OVERTEMP`. The defaults are **55 °C HOT** and **50 °C COLD**.

By default, every RUN starts a supervised commissioning cycle before granting normal drive. The pilot starts at up to 1.5 A within the pilot limits, profile and input budget, then uses measured output voltage × current to adjust toward the selected pilot ceilings. The defaults are 2.5 A and 15 W. A low pilot power ceiling can also reduce the initial voltage reference. By default, commissioning requires at least 10 J of measured output, a 0.75 °C HOT rise and a 1 °C increase in HOT-to-COLD separation. Profiles below 5 W nominal retain the 10 J requirement and use a 0.125 °C HOT rise and a 0.5 °C increase in separation. A warm start can remain at limited power while HOT cools. It qualifies after a fresh rise from its low point. The default timeout is 45 seconds, or 75 seconds when HOT initially exceeds COLD by more than 3 °C. TEMP waits to commission until there is demand for cooling.

During normal operation, fresh probe pairs are compared with the RUN anchor and sliding baselines up to 60 seconds old. The monitor checks for reversed temperature trends, loss of HOT separation from its session peak under comparable drive, flat probe readings close to each other at sustained high power, and a flat HOT response while COLD falls after a significant power increase. The power-step check starts at the end of the pilot. It carries history across periods of zero TEMP demand and counts only powered energy. An attached and detached probe can produce the same readings under some loads and airflow. Qualify the thermal thresholds with the assembled heatsink, probe mounts and loads.

### Configure temperature mode

```sh
.venv/bin/python host/control.py configure 12.0 3.0 --mode temp --target 18.25 --run
.venv/bin/python host/control.py target 17.50
```

Use `--mode fixed` to save a fixed CC/CV profile. Without `--mode`, `configure` retains the selected mode. The factory mode is FIXED. TEMP defaults to 20 °C, Kp 300 mA/°C, and Ki 5 mA/(°C·s). The gains are starting values for bench tuning. A live target change takes effect without a flash write. To persist it, STOP and then SAVE. FIXED latches `COLD_FLOOR` below the selected floor, which defaults to 10 °C. TEMP uses the selected target range. Condensation remains possible above 10 °C when the ambient dew point is higher.

The PI controller steps on each successful COLD conversion, roughly once per second. The default demand slew is 100 mA/s. The controller limits integration at the slew and current bounds. At 0.50 A demand and above, drive uses CC/CV with the current rounded down in 50 mA steps. With a saved profile present, TEMP uses the lower of the current and saved setting for each electrical ceiling.

The TPS55289 datasheet §7.6.2 puts the current limit and its enable bit in one read/write byte, register `02h`. Firmware updates it with the enable bit set in a single-byte transaction (§7.5.6) and verifies the byte by readback. The voltage reference uses ordered `00h` then `01h` writes (§7.6.1). Live updates bound intermediate register values, reduce current before raising the reference when the budget requires it, and wait for a falling output to settle before granting more current. Any write or readback failure latches `BUS` and drops EN through the permission GPIO. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf) · [TI evaluation guide §4.4, steps 5–6](https://www.ti.com/lit/pdf/slvucf2#page=8)

For positive demand below 0.50 A, TEMP keeps the current limit at 0.50 A and tapers the voltage reference using the measured load estimate down to the first DAC step at or above 0.8 V. The minimum delivered current depends on the TEC and its temperature gradient. Zero demand disables output. STOP and faults drop permission. If converter permission was active when a fault occurred, firmware also attempts a bounded MODE_OFF write after dropping permission. TPS55289 current-sense accuracy is specified only from 2 V at ISN. Validate regulation, sensed current and short/open-load behavior on the bench below 2 V. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf)

In STATUS, `active` indicates an armed session, including zero TEMP demand with `run=0`. `commissioning=1` indicates that the RUN session is waiting for a verified thermal response. `mode`, `target_c`, `kp`, `ki`, and `limits` describe the selected profile. `drive_ma` reports the programmed current limit while OE is on, or zero while off. `demand_ma` reports TEMP demand. The legacy `duty_pct` field reports demand as a percentage of 0.50 A, capped at 100%. The RUN LED follows `run`. STOP ends the session before changing mode, ceilings, gains or setup limits, or writing flash.

The fixed **12 V fan output** is powered from qualified PD independently of TEC RUN/STOP. The default REQUIRED mode expects two pulses per revolution and checks four consecutive 500 ms windows in the **600–4400 RPM** range. With the default window, both pulse phases must last at least 1.5 ms and periods must be 6.5–52.5 ms. Pulse counts allow one edge of quantization at the floor. The pulse filter follows changes to the REQUIRED window. ANY requires recurring tach pulses with both phases at least 100 µs and a complete pulse within one second. OFF bypasses tach qualification. Loss of tach qualification in REQUIRED or ANY during an active session latches `FAN_FAULT`. STATUS reports qualification as `fan_ready`; OFF reports it as satisfied. PWM is unwired. The board specifies a continuous fan budget of **3.6 W (12 V / 0.30 A)**.

## Setup limits

Send `STOP` before changing protections, `SET`, gains, or the lock state. This also applies when TEMP is armed at zero demand. You can tighten limits within the locked band. `UNLOCK LIMITS` authorizes settings outside that band, including turning checks off. Changes apply in RAM. `SAVE` persists the settings and lock state. To relock, restore all protections to their default band, send `LOCK LIMITS`, then `SAVE`.

| Command | Default | Unlocked range or behavior |
|---|---|---|
| `LIMITS HOT <cutoff_c>` | 55 °C | −55 to 125 °C |
| `LIMITS COLD <fixed_floor_c> <cutoff_c>` | 10 °C / 50 °C | −55 to 125 °C. Floor below cutoff while both checks are on |
| `LIMITS TEMP <min_c> <max_c>` | 10 to 50 °C | −55 to 125 °C, min ≤ max. With COLD-CUTOFF on, max ≤ COLD cutoff |
| `LIMITS FAN REQUIRED <min_rpm> <max_rpm>` | 600–4400 RPM | 1–65535 RPM, min < max |
| `LIMITS FAN ANY` or `LIMITS FAN OFF` | REQUIRED | ANY requires recurring tach pulses. OFF waives tach supervision |
| `LIMITS PILOT <ma> <mw>` | `2500 15000` | 0–6350 mA in 50 mA steps and 1–65535 mW |
| `LIMITS PILOT-START <ma>` | `1500` | 0–6350 mA in 50 mA steps |
| `LIMITS RESPONSE <hot> <gap> <low_hot> <low_gap> <joules> <timeout_s> <warm_s>` | `12 16 2 8 10 45 75` | 0–65535 per argument. Low-power values must be at most the corresponding normal values, and timeout ≤ warm timeout |
| `LIMITS DETACH <hot_drop> <gap_drop> <flat_gap> <flat_motion> <step_hot> <first_hot> <step_cold>` | `128 64 32 8 12 4 48` | 0–65535 per argument, with first step HOT rise ≤ normal step HOT rise |
| `LIMITS BUDGET <input_ma> <reserve_mw> <efficiency_pct>` | `4100 6000 85` | 0–65535 mA, 0–65535 mW, 0–100% |
| `LIMITS PD <min_mv> <max_mv> [qualify_ms]` | `18000 22000 1000` | 0–65535 mV and ms, min ≤ max. Omit the delay to keep the current value |
| `LIMITS PROBES <age_ms> <failures>` | `2000 2` | 0–65535 ms and 0–255 consecutive failures. A zero value disables that invalidation rule |
| `LIMITS CONTROL <slew_ma_per_s> <temp_floor_ma>` | `100 500` | 0–65535 mA/s and 0–6350 mA in 50 mA steps. Zero slew removes the rate cap. Zero floor disables voltage tapering below a current floor |
| `GAINS <kp> <ki>` | `300 5` | 0–65535 per gain. Zero Ki selects proportional control |

RESPONSE and DETACH temperature changes use 1/16 °C DS18B20 steps. A higher required rise or delivered energy, a shorter timeout, smaller detachment drops, or wider flat-reading bands tighten the default response bands.

Use `LIMITS CHECK <name> ON` or `OFF` for these switches. All default to ON except `AUTOSTART`.

| Check | Effect when OFF |
|---|---|
| `BUDGET` | Applies the requested output ceilings without measured-input power derating |
| `PD-WINDOW`, `PD-FAULT` | Ignores the firmware input window or PD fault GPIO, respectively. Hardware PD gating and UVLO still control EN |
| `INPUT-EFUSE` | Ignores the eFuse fault GPIO. The hardware eFuse still disconnects on a trip |
| `INTERLOCK-TEST` | Skips the GP14 proof pulse. An open loop still clamps EN and prevents RUN |
| `DELIVERY`, `DRIVER-FAULT` | Skips the ADC open/short or collapsed-output check, or the converter fault pin and status checks, respectively. The converter's hardware protections still act |
| `OUTPUT-PRESENT`, `OUTPUT-LIMIT` | Skips OFF-state voltage/current detection or sustained excess above the applied limits, respectively |
| `HOT-CUTOFF`, `COLD-CUTOFF`, `COLD-FLOOR` | Waives the respective fresh-reading temperature trip |
| `PROBES` | Allows missing or stale readings in FIXED. TEMP still requires usable COLD readings to control temperature |
| `RESPONSE` | Waives the polarity and detachment checks. If the pilot is enabled, commissioning ends at the configured delivered energy or timeout |
| `PILOT` | Starts at the selected drive subject to the other enabled checks. The response monitor can still enforce commissioning and running thermal checks |
| `AUTOSTART` | Requires an explicit RUN request after power-up |
| `CORE0-STALL` | Allows output to remain armed if USB and user code stop making progress |

For FIXED without probes, disable both `PROBES` and `RESPONSE`. Disable `PILOT` as well if you want immediate normal drive. `AUTOSTART ON` allows the saved profile to arm after a cold boot once its selected checks qualify. SAVE arms a later boot after the STOP used to edit the profile. A later STOP or retained protective fault inhibits automatic restart and requires explicit RUN. A subsequent SAVE can rearm after a normal STOP. A watchdog reset retains the restart inhibit. When the MCU is in reset or has blank firmware, the hardware keeps EN off.

With both USB cables disconnected, jumpers across pins 1 and 2 of **each** of `J_STOP` and `J_THERMO` substitute closed contacts for the external interlock harness on this revision. The jumpers bypass those two external loop contacts. The on-board thermal switch, converter EN clamp, eFuse and reset-default-off circuit remain in the power path. A separate switch or thermal link in the TEC power lead is independent of these headers. [Hardware interlock wiring](../docs/hardware-interlock.md)

```sh
.venv/bin/python host/control.py configure 15.965 6.35 --unlock-limits
.venv/bin/python host/control.py limits budget 4500 6000 85
.venv/bin/python host/control.py limits check pilot off
.venv/bin/python host/control.py save
.venv/bin/python host/control.py status
```

STATUS reports numeric values in `limits`, including `unlocked` and the selected `fan_mode`. Fields ending in `_cc` use hundredths of a degree Celsius. `checks` reports each switch as 0 or 1 and `overrides` lists changed numeric groups, including SET or GAINS outside their locked bands. `saved` reports whether a valid flash profile exists. STATUS shows current RAM settings, including unsaved edits.

The legacy `ALLOW-SUBAMBIENT ON` command sets the FIXED floor to −55 °C after unlocking. `OFF` restores 10 °C. The host `configure --allow-subambient` option still sends this command and saves the profile.

## Saved profile and flash safety

SAVE writes a CRC32-checked 96-byte v5 record to the final **4 KiB sector**, offset `0x00FFF000` / XIP address `0x10FFF000`. It stores electrical limits, mode, target, gains, setup limits, runtime protections and lock state. V1 records load in FIXED mode with the default target and gains. Valid v2 and v3 targets clamp to the default 10–50 °C range. V1–v3 use default setup limits with any v3 subambient opt-in migrated to a −55 °C FIXED floor and an unlocked profile. V4 retains its setup limits and lock state. V1–v4 use the default runtime protections, with autostart off. Existing profiles default to core0 stall detection enabled. SAVE stores the opt-out in a v5 profile flag. Migration occurs on read and the next SAVE writes v5. Runtime JEDEC identification requires **EF 40 18** before loading or saving a profile or enabling output.

The two preceding sectors hold the safety journal. Records append one 256-byte page at a time, skip identical states and preserve the newest record while erasing the other sector at rollover. Before asserting converter permission, firmware verifies the restart policy in the journal. The default restart inhibit leaves output off after a power cycle, even if a fault record write was interrupted. An armed autostart profile stores a separate journal state. STOP and protective faults replace that state.

Permission is LOW during writes. Core1 uses the SDK flash lockout to pause core0 in RAM while XIP is suspended. If core0 cannot acknowledge within 25 ms, core1 skips the write. Core1 refreshes its 500 ms watchdog around erase/program and verifies readback before acknowledging a save or granting permission. After a write it restarts tach sampling to exclude the interrupt blackout. The next full window revalidates prior fan qualification, with up to one second allowed for a fresh ANY-mode pulse. Native tests inject synthetic ADC, switch, EN, tach, temperature and flash signals. Bench verification is pending for the revised PCB, sensor response, tach timing, output discharge, power cuts and thermal behavior.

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

## User code on core0

Core1 owns the converter I²C bus, GP2 output permission, fault and interlock inputs, ADC, temperature probes, fan tach, limits and watchdog. Core0 services USB CDC and calls `user_setup()` once, then `user_loop()` on each pass. The default hooks are empty. Core1 starts on every boot, with or without custom code and with or without PROGRAM connected.

Implement either hook in a C file and include [`pd_user.h`](include/pd_user.h). The hooks can request voltage/current ceilings with `pd_user_set(mV, mA)`, select TEMP or FIXED with `pd_user_temp_mode(bool)`, set a target in centi-degrees Celsius with `pd_user_target(centi_c)`, and arm or stop with `pd_user_start()` or `pd_user_stop()`. Use `pd_user_read_status(&status)` to read a snapshot of electrical and thermal telemetry, applied settings, readiness, output state and the fault string. Check `hot_valid` and `cold_valid` before using readings in sixteenths of a degree Celsius.

The API and USB submit one request at a time to the same core1 command handler. API calls wait for a decision and return true when accepted. A target can be accepted and clamped, so read status for the resulting target. SET and mode changes require a stopped session. RUN uses the configured qualification and startup checks. STOP latches the output off. A user hook can use active limits, including previously unlocked settings. Change protections and unlock limits through the existing USB commands. Call the API from the foreground hooks and return from each hook promptly so USB and the heartbeat can make progress.

By default, if the core0 loop stops making progress for **2 seconds**, core1 drops permission and latches `CORE0_STALL` on its next supervision pass, including when TEMP is armed at zero demand. A fresh heartbeat and an explicit RUN are required to re-arm. The watchdog still covers core1. A core1 stall triggers a watchdog reset and the hardware holds output off. If core0 cannot acknowledge the flash lockout, the stall reason remains in watchdog scratch until a full power loss. In that case the previous flash restart policy still applies to a later cold boot. To opt out after STOP, send `UNLOCK LIMITS` followed by `LIMITS CHECK CORE0-STALL OFF`. Send `SAVE` to persist the setting.

This split provides an API boundary only. There is no MPU isolation. User C code can still access shared memory, peripherals and watchdog registers directly. Keep those resources under supervisor ownership. The SDK default alarm pool is disabled so core1 delays and flash lockout timeouts can progress without interrupts on core0. Use short, time-based work in the hooks or an explicitly created alarm pool for user-owned timers.

From `firmware/`, build the [target ramp example](examples/target_ramp.c) using the same toolchain and SDK as the normal build:

```sh
.venv/bin/cmake -S . -B build/ramp -DPICO_SDK_PATH="$(pwd)/../../pico-sdk" \
  -DPD_USER_SOURCE="$(pwd)/examples/target_ramp.c"
.venv/bin/cmake --build build/ramp -j
```

Flash `build/ramp/general_pd.uf2`. With the hardware ready, send `MODE TEMP`, `TARGET 25`, then `RUN`. The example requests a 0.5 °C lower target every 10 seconds down to 20 °C when the active limits allow it. It checks that TEMP is armed before requesting any change. Use `-DPD_USER_SOURCE=/absolute/path/to/my_hooks.c` for your own program.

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
