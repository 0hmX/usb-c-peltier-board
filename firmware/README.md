# RP2040 USB control and firmware

The board has **PD IN** for Peltier power and **PROGRAM** for configuration and firmware updates. PROGRAM can power the logic by itself; it cannot energize the Peltier without qualified PD power. The development board uses GP11 for TEC direction, GP12 for the active-low eFuse fault, GP13 for converter enable readback, and GP14 for bridge enable.

The application uses the **official Raspberry Pi Pico SDK 2.2.0** and its pinned **TinyUSB 0.18.0** submodule. A 12 MHz crystal supplies the SDK's system/USB clocks. External flash is **Winbond W25Q128JVSIQ, 16 MiB**; SDK `boot2_w25q080` uses the compatible Winbond quad command set. USB enumeration, flash programming, and converter operation on the development board await bench validation.

## Configure and start over USB

```sh
python3 -m venv .venv
.venv/bin/pip install -r host/requirements.txt
.venv/bin/python host/control.py configure 12.0 3.0
```

This sends STOP → SET → SAVE, storing the **12 V / 3.0 A** profile for the reference assembly. Connect PD, then send `run` once PD, the configured tach check and both probes are ready. With PD already qualified, `configure --run` saves and then sends RUN. Unplugging PROGRAM leaves an operating output running on PD.

```sh
.venv/bin/python host/control.py configure 12.0 3.0 --run
.venv/bin/python host/control.py status
.venv/bin/python host/control.py stop
.venv/bin/python host/control.py run
```

Firmware uses the shared Raspberry Pi Pico SDK CDC ID (VID `2E8A`, PID `000A`) with the USB product string `USB-C Peltier PD Driver`. PROGRAM declares a bus-powered USB configuration at up to 200 mA. Measure pre-configuration and active USB current on the board. The host selects a single matching product and checks its STATUS response before sending control commands. Some systems expose only a generic serial description. [Raspberry Pi USB PID allocations](https://github.com/raspberrypi/usb-pid) Use `--port /dev/cu.usbmodem…` or `--port COM…` before the command when needed. Any serial terminal also works with newline-terminated commands; CDC does not depend on the selected baud rate.

| Command | Behavior |
|---|---|
| `SET 12000 5500` | Set requested millivolt and milliamp ceilings atomically after STOP |
| `MODE FIXED` / `MODE TEMP` | Select fixed CC/CV or closed-loop heating and cooling after STOP |
| `POLARITY COOL` / `POLARITY HEAT` | Select FIXED direction. While FIXED is running, the driver ramps down and checks bridge supply voltage before changing direction |
| `TARGET 18.25` | Set the COLD target in 0.01 °C steps. Accepts −55 to 125 °C and reports `OK TARGET CLAMPED <C>` for values outside the selected TEMP range, which defaults to 10–50 °C. Changes take effect on the next TEMP sample |
| `GAINS 300 5 100` | Set Kp, Ki and optional Kd after STOP. With two arguments, Kd keeps its selected value |
| `LIMITS …` | Edit setup limits after STOP. See [setup limit commands](#setup-limits) |
| `UNLOCK LIMITS` / `LOCK LIMITS` | Enable extended setup ranges after STOP, or relock once all values are within the default safe band |
| `SAVE` | Save the current profile while OFF and acknowledge after flash readback |
| `RUN` / `START` | Start when PD, the selected tach check, probes, readbacks and limits are ready |
| `STOP` | End the run and begin output discharge. `ERR STOP_BUS` indicates failed converter communication and an immediate hardware shutdown |
| `STATUS` | One JSON line with output state, measurements, settings, faults, probe readings and the charger budget summary |
| `BOOT` | Disable output, then enter the built-in RP2040 USB BOOTSEL loader |

While locked, `SET` accepts **2.1–15 V in 0.1 V steps** and **0.50–6.00 A in 0.05 A steps**. After `UNLOCK LIMITS`, it accepts integer millivolts and milliamperes through 65535 and clamps to the TPS55289 range. REF covers **802–15965 mV** nominal with internal feedback ratio 0.0752. The 10 mΩ shunt gives **0–6350 mA** in 50 mA ILIM steps. The firmware rounds down to the DAC step within those bounds. Inspect `set_mv` and `limit_ma` in STATUS for the stored ceilings. At very low current or with an unloaded output, the default delivery check can trip. [TPS55289 datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf)

The default output profile is **12 V / 3.0 A**. The HUSB238 starts by requesting up to 20 V at 1.25 A. Firmware reads the charger's fixed offers and requests the one with the highest wattage. Equal-wattage offers favor higher voltage. With fan supervision on, firmware prefers an offer at 15 V or above. It waits for the sink to confirm the selected voltage and current before allowing RUN. If an offer does not establish that contract, it tries the next eligible offer. If that contract changes during operation, output switches off. [HUSB238 datasheet](https://cdn-learn.adafruit.com/assets/assets/000/125/150/original/husb238_datasheet_full.pdf) · [HUSB238 register map](https://en.hynetek.com/uploadfiles/site/219/news/eb6cc420-847e-40ec-a352-a86fbeedd331.pdf)

The nominal TEC power budget is **(charger voltage × current × (1 − margin) − fan/logic reserve) × 85% converter efficiency**. The current used is capped at 5 A, below the input eFuse's 5.42 A minimum trip (3.09 kΩ ILIM). The defaults are a 12% margin and a 3 W reserve. A 45 W contract at 20 V / 2.25 A leaves 31.1 W. A 65 W contract leaves 46.0 W. A 100 W contract leaves 72.3 W. STATUS includes that nominal budget in `pd_status`, for example `PD: 45 W charger (20.0 V 2.25 A), TEC limited to 31.1 W`. The active limit also accounts for measured input voltage droop and the configured output ceilings. The converter current limit ramps up at 0.5 A/s by default.

The converter can use fixed 5–20 V inputs. The TEC stays off when the charger has no PD contract, offers only 5 V, or leaves less than 5 W. STATUS reports `charger too weak`. The fan regulator needs more than 12 V. With the fan voltage check on, a 9 V or 12 V contract keeps the TEC off and STATUS reports `fan needs ≥15 V charger`. `LIMITS CHECK FAN-VOLTAGE OFF` waives the voltage rule independently of tach supervision. `LIMITS FAN OFF` waives both.

With the budget enabled, the programmed voltage reference times the current limit fits the selected budget, including during register updates. A valid output measurement lets firmware estimate the load resistance and choose a higher current at a lower voltage. With no load estimate, it caps the current at the selected voltage ceiling. The board's eFuse limit and actual converter efficiency still affect the usable power.

The output starts OFF after every reset. USB STOP or a fault switches it off. Once power, fans, probes and readbacks are ready, send `RUN` or call `pd_user_start()` to start again. With default limits, PD must be stable for one second and REQUIRED or ANY tach must pass four consecutive windows.

GP12 LOW reports an eFuse trip while PD is qualified, even when the input voltage drops on the same poll. GP13 reports converter enable. A mismatch stops output. By default, current or voltage must match the commanded output after settling. While `discharging=1` in STATUS, wait before sending RUN, START or SAVE. The host tool waits after STOP.

POWER indicates logic supply. During output, RUN is solid when the TEC budget is 70 W or more (a 100 W charger gives 72.3 W) and slow-blinks below that (a 90 W charger gives 64.8 W). FAULT slow-blinks for a weak, missing or fan-incompatible contract while waiting for power. A latched fault lights FAULT steadily. The first fault stays visible until RUN succeeds. Normal current limiting is permitted (`cc=1`). Voltage is regulated before the 10 mΩ shunt, so load voltage is approximately 10 mV lower per ampere.

RP2040 has no factory VREFINT calibration equivalent. Conversions explicitly assume **3300 mV ADC_AVDD**; LDO, filter, ADC, shunt, and divider tolerances make readings approximate. Measure ADC_AVDD and change `PD_ADC_REFERENCE_MV` if calibration is needed. Current limiting uses the converter’s analog loop. The firmware reports `LIMIT` if the voltage or current average exceeds its commanded limit in two consecutive four-sample windows. The voltage margin is 600 mV and the current margin is the greater of 175 mA or 10% of the commanded current. The default PD voltage check requires a measured input within 10% of the confirmed contract and inside the configured absolute window. GP2 directly controls converter EN. PROGRAM attachment uses its ADC3 reading with **4.2 V attach / 3.8 V detach** hysteresis, so a self-powered board keeps D+ disconnected when PROGRAM VBUS is absent.

## HOT protection and COLD control

Connect **one three-wire, externally powered DS18B20 per port**, mounted to the corresponding HOT and COLD surfaces. By default, both modes require both probes. Each port uses **3V3 / DATA / GND**, following schematic pins 1 / 2 / 3. Check the connector pin numbers against the schematic. HOT uses GP8 and COLD uses GP9. The buses are independent; each has a 4.7 kΩ pull-up to 3V3. Check a probe's actual wire mapping rather than assuming cable colors. Parasite-powered two-wire probes and multiple probes on one port are unsupported. These GPIO ports can also carry other 3.3 V digital signals with application firmware changes; this firmware speaks DS18B20 only.

The driver checks presence, ROM family 0x28 and ROM CRC, external power, conversion busy/completion, and scratchpad CRC/configuration before publishing a reading. Compatible probes may return different values in scratchpad bytes 5 and 7. Conversion waits are scheduled for 800 ms, including setup margin above the sensor's 750 ms maximum; the application continues USB, PD, and watchdog work during that interval. Each sample uses resets for ROM identification, external power detection, conversion and scratchpad reading. Reset and data transactions mask interrupts for individual timing-sensitive slots up to approximately 70 µs. The default tach pulse phases must be at least 1.5 ms. IRQ latency can shift timestamps by one slot, so qualify fans near the minimum pulse-width limit on the bench. No sensor EEPROM is written. Nominal updates arrive about once per second. The next conversion is scheduled 20 ms after a good reading to leave more time for a retry within the two-second age limit.

STATUS reports `hot_c` / `cold_c` in Celsius, `hot_valid` / `cold_valid` as 0 or 1, `hot_age_ms` / `cold_age_ms` since the last successful sample, and `hot_status` / `cold_status`. Invalid temperatures are **null**; age is null until a successful sample exists. With the default probe limits, a previous good reading stays valid through one failed read and its retry. Two consecutive failures or an age above two seconds invalidate it. Status values include WARMUP, CONVERTING, OK, MISSING, BUS, ROM_CRC, FAMILY, PARASITE, CONVERSION, CRC, DATA, and STALE. The host tool validates these fields and prints them with the rest of the JSON.

The sensor's initial +85 °C register is withheld until a conversion is observed busy and then complete. A sensor brownout or reconnect during conversion can still yield a CRC-valid reset reading. With probe supervision enabled, an invalid or stale probe during an active session reports `HOT_SENSOR` or `COLD_SENSOR`, including at zero TEMP demand. A fresh reading above the selected HOT or COLD cutoff reports `OVERTEMP` or `COLD_OVERTEMP`. The defaults are **55 °C HOT** and **50 °C COLD**.

### Configure temperature mode

```sh
.venv/bin/python host/control.py configure 12.0 3.0 --mode temp --target 18.25 --run
.venv/bin/python host/control.py target 17.50
```

FIXED defaults to COOL. Use `--polarity heat` when saving a heating profile, or run `host/control.py polarity heat` to change direction on the board. Both HOT and COLD over-temperature cutoffs and the required probe checks apply during heating and cooling.

TEMP maintains the temperature at the **COLD** probe. The PID error is measured temperature minus target. **Positive demand cools, negative demand heats.** The default target is 20 °C. Set the usable target range with `LIMITS TEMP <min_c> <max_c>`. The defaults are 10–50 °C. A live TARGET change applies on the next COLD sample. STOP and SAVE to store it for the next boot.

The controller updates after each valid COLD conversion, about once per second. The default gains are Kp **300 mA/°C**, Ki **5 mA/(°C·s)** and Kd **100 mA·s/°C**. The derivative uses a filtered change in the measured temperature. The drive starts at a magnitude of 100 mA demand and returns to zero below 50 mA. This hysteresis keeps small demand changes around zero from switching the bridge. TEMP uses the same live voltage and current ceilings shown in STATUS. A saved profile supplies their starting values at boot.

To reverse direction, firmware ramps down the current limit and clears converter OE with discharge enabled. The ADC measures the bridge supply after the shunt. It must stay at or below **0.9 V for 100 ms** before the bridge opens. A gap over 50 ms restarts the window. Firmware then drops EN, waits at least 20 ms with GP14 LOW, sets GP11, waits 20 ms, restores GP14 HIGH and waits another 20 ms before starting the converter. The rail must remain below the limit when changing or enabling the gates. Confirm the threshold and gate delays on the assembled board. [TI converter datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf) · [Vishay gate-driver datasheet](https://www.vishay.com/docs/83469/vom1271.pdf)

The TPS55289 datasheet §7.6.2 puts the current limit and its enable bit in one read/write byte, register `02h`. Firmware updates it with the enable bit set in a single-byte transaction (§7.5.6) and verifies the byte by readback. The voltage reference uses ordered `00h` then `01h` writes (§7.6.1). Live updates bound intermediate register values, reduce current before raising the reference when the budget requires it, and wait for a falling output to settle before granting more current. Any write or readback failure reports `BUS` and drops EN through the permission GPIO. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf) · [TI evaluation guide §4.4, steps 5–6](https://www.ti.com/lit/pdf/slvucf2#page=8)

For nonzero demand below 0.50 A in either direction, TEMP tapers the voltage reference and caps current at 0.50 A. It uses the measured load estimate to taper down to the first DAC step at or above 0.8 V. The minimum delivered current depends on the TEC and its temperature gradient. The converter uses PFM at light load to preserve efficiency. Zero demand, STOP and BOOT clear OE and discharge the rail before opening the bridge. Faults open the bridge immediately and keep EN asserted only when the firmware can verify OE is clear. Shutdown drops both GPIOs if communication or EN readback fails, or if the rail has yet to discharge after 750 ms. BOOT waits for shutdown before entering the ROM loader. After power loss or a hardware shutdown, active discharge may be unavailable and residual charge can delay restart. TPS55289 current-sense accuracy is specified only from 2 V at ISN. Validate regulation, sensed current and short/open-load behavior on the bench below 2 V. [TI datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf)

In STATUS, `active` indicates an armed session, including zero TEMP demand with `run=0`. `mode`, `polarity`, `target_c`, `kp`, `ki`, `kd`, and `limits` describe the selected profile. `direction` reports GP11. `drive_ma` reports the programmed current limit while OE is on, or zero while off. `demand_ma` reports signed TEMP demand. `drive_floor_pct` reports demand magnitude as a percentage of the configured current floor, capped at 100%. STATUS version 2 sends a single JSON line. The host also reads the older two-line response and its `duty_pct` field. STOP ends the session before changing mode, ceilings, gains or setup limits, or writing flash.

The fixed **12 V fan output** is powered from qualified PD independently of TEC RUN/STOP. The default REQUIRED mode expects two pulses per revolution and checks four consecutive 500 ms windows in the **600–4400 RPM** range. With the default window, both pulse phases must last at least 1.5 ms and periods must be 6.5–52.5 ms. Pulse counts allow one edge of quantization at the floor. The pulse filter follows changes to the REQUIRED window. ANY requires recurring tach pulses with both phases at least 100 µs and a complete pulse within one second. OFF bypasses tach qualification. Loss of tach qualification in REQUIRED or ANY during an active session reports `FAN_FAULT`. STATUS reports qualification as `fan_ready`; OFF reports it as satisfied. PWM is unwired. The board specifies a continuous fan budget of **3.6 W (12 V / 0.30 A)**.

## Setup limits

Send `STOP` before changing protections, `SET`, gains, or the lock state. This also applies when TEMP is armed at zero demand. You can tighten limits within the locked band. `UNLOCK LIMITS` authorizes settings outside that band, including turning checks off. Changes apply in RAM. `SAVE` persists the settings and lock state. To relock, restore all protections to their default band, send `LOCK LIMITS`, then `SAVE`.

| Command | Default | Unlocked range or behavior |
|---|---|---|
| `LIMITS HOT <cutoff_c>` | 55 °C | −55 to 125 °C |
| `LIMITS COLD <cutoff_c>` | 50 °C | −55 to 125 °C |
| `LIMITS TEMP <min_c> <max_c>` | 10 to 50 °C | −55 to 125 °C, min ≤ max. With COLD-CUTOFF on, max ≤ COLD cutoff |
| `LIMITS FAN REQUIRED <min_rpm> <max_rpm>` | 600–4400 RPM | 1–65535 RPM, min < max |
| `LIMITS FAN ANY` or `LIMITS FAN OFF` | REQUIRED | ANY requires recurring tach pulses. OFF waives tach supervision |
| `LIMITS BUDGET <margin_pct> <reserve_mw>` | `12 3000` | 0–100% margin and 0–65535 mW reserve |
| `LIMITS PD <min_mv> <max_mv> [qualify_ms]` | `4500 22000 1000` | 0–65535 mV and ms, min ≤ max. Omit the delay to keep the current value |
| `LIMITS PROBES <age_ms> <failures>` | `2000 2` | 0–65535 ms and 0–255 consecutive failures. A zero value disables that invalidation rule |
| `LIMITS CONTROL <slew_ma_per_s> <temp_floor_ma>` | `500 500` | 0–65535 mA/s and 0–6350 mA in 50 mA steps. Zero slew removes the normal rate cap. Reversal still ramps down at 500 mA/s in that case. Zero floor disables low-current voltage tapering |
| `GAINS <kp> <ki> [kd]` | `300 5 100` | 0–65535 per gain. Locked limits are Kp 0–2000, Ki 1–200, Kd 0–2000 |

Use `LIMITS CHECK <name> ON` or `OFF` for these switches. All default to ON.

| Check | Effect when OFF |
|---|---|
| `BUDGET` | Applies the requested output ceilings without measured-input power derating |
| `PD-WINDOW` | Waives the configured voltage window and its 10% agreement check |
| `FAN-VOLTAGE` | Waives the fan supply voltage threshold while keeping the chosen tach check |
| `INPUT-EFUSE` | Ignores the eFuse fault GPIO. The hardware eFuse still disconnects on a trip |
| `DELIVERY`, `DRIVER-FAULT` | Skips the ADC open/short or collapsed-output check, or the converter fault pin and status checks, respectively. The converter's hardware protections still act |
| `OUTPUT-PRESENT`, `OUTPUT-LIMIT` | Skips OFF-state voltage/current detection or sustained excess above the applied limits, respectively |
| `HOT-CUTOFF`, `COLD-CUTOFF` | Waives the respective fresh-reading temperature trip |
| `PROBES` | Allows missing or stale readings in FIXED. TEMP still requires usable COLD readings to control temperature |
| `CORE0-STALL` | Allows output to remain armed if USB and user code stop making progress |

```sh
.venv/bin/python host/control.py configure 15.965 6.35 --unlock-limits
.venv/bin/python host/control.py limits budget 15 4000
.venv/bin/python host/control.py save
.venv/bin/python host/control.py status
```

STATUS reports numeric values in `limits`, including `unlocked` and the selected `fan_mode`. Fields ending in `_cc` use hundredths of a degree Celsius. `checks` reports each switch as 0 or 1 and `overrides` lists changed numeric groups, including SET or GAINS outside their locked bands. `saved` reports whether a valid flash profile exists. STATUS shows current RAM settings, including unsaved edits.

## Saved profile and flash safety

SAVE alternates CRC32-checked v7 records between the final two **4 KiB sectors** at XIP addresses `0x10FFE000` and `0x10FFF000`. Firmware loads the newest intact record at boot. An interrupted save leaves the previous record available. It stores ceilings, mode, fixed polarity, target, gains, setup limits and lock state. Firmware reads valid v1–v7 profiles. Older profiles use COOL and the default derivative gain. Legacy fixed-input current settings are replaced by the negotiated contract. The next SAVE writes the selected settings. The firmware checks for the expected JEDEC ID (**EF 40 18**) before reading or saving a profile.

Permission is LOW during writes. Core1 uses the SDK flash lockout to pause core0 in RAM while XIP is suspended. If core0 cannot acknowledge within 25 ms, core1 skips the write. Core1 refreshes its 500 ms watchdog around erase/program and verifies readback before acknowledging a save. After a write it restarts tach sampling to exclude the interrupt blackout. The next full window revalidates prior fan qualification, with up to one second allowed for a fresh ANY-mode pulse. Native tests inject synthetic ADC, EN, tach, temperature and flash signals. Bench verification is pending for the revised PCB, sensor response, tach timing, output discharge, power cuts and thermal behavior.

## Build

A GNU Arm Embedded toolchain providing `arm-none-eabi-gcc` is required. The verified build uses GCC 12.3.1 and CMake 3.31.6. Put the compiler on PATH or pass `-DPICO_TOOLCHAIN_PATH=/path/to/toolchain` to CMake. SDK dependencies stay outside the tracked repository:

```sh
git clone --depth 1 --branch 2.2.0 https://github.com/raspberrypi/pico-sdk.git ../../pico-sdk
git -C ../../pico-sdk submodule update --init --depth 1 lib/tinyusb
.venv/bin/pip install -r requirements.txt
.venv/bin/cmake -S . -B build -DPICO_SDK_PATH="$(pwd)/../../pico-sdk"
.venv/bin/cmake --build build -j
```

The pinned SDK commit is `a1438dff1d38bd9c65dbd693f0e5db4b9ae91779`; TinyUSB is `86ad6e56c1700e85f1c5678607a762cfe3aa2f47`. The SDK fetches its official picotool when needed for UF2 generation. Outputs are **`build/general_pd.uf2`**, `general_pd.bin`, and `general_pd.elf`. The linker derives from the official SDK map and limits application flash to `0x00FFE000` bytes, leaving both profile sectors reserved. GitHub Actions uploads the verified UF2 for each build and attaches it to published releases.

Native checks:

```sh
sh test/run-safety-tests.sh
python3 -m unittest discover -s host -p 'test_*.py'
python3 test/check_uf2.py build/general_pd.uf2
```

## User code on core0

Core1 owns the shared converter and PD sink I²C bus, GP2 output permission, fault inputs, ADC, temperature probes, fan tach, limits and watchdog. Core0 services USB CDC and calls `user_setup()` once, then `user_loop()` on each pass. The default hooks are empty. Core1 starts on every boot, with or without custom code and with or without PROGRAM connected.

Implement either hook in a C file and include [`pd_user.h`](include/pd_user.h). The hooks can request voltage/current ceilings with `pd_user_set(mV, mA)`, select TEMP or FIXED with `pd_user_temp_mode(bool)`, set a target in centi-degrees Celsius with `pd_user_target(centi_c)`, and arm or stop with `pd_user_start()` or `pd_user_stop()`. Use `pd_user_read_status(&status)` to read a snapshot of electrical and thermal telemetry, applied settings, readiness, output state and the fault string. Check `hot_valid` and `cold_valid` before using readings in sixteenths of a degree Celsius.

The API and USB submit one request at a time to the same core1 command handler. API calls wait for a decision and return true when accepted. A target can be accepted and clamped, so read status for the resulting target. SET and mode changes require a stopped session. RUN uses the configured qualification and startup checks. STOP switches off the output. A user hook can use active limits, including previously unlocked settings. Change protections and unlock limits through the existing USB commands. Call the API from the foreground hooks and return from each hook promptly so USB and the heartbeat can make progress.

If the core0 loop stops making progress for **2 seconds**, core1 switches off the output and reports `CORE0_STALL`, including when TEMP is armed at zero demand. A fresh heartbeat and RUN can start it again. The watchdog still covers core1. Its reset leaves output off. To opt out, STOP, unlock the limits, send `LIMITS CHECK CORE0-STALL OFF`, and SAVE.

This split provides an API boundary only. There is no MPU isolation. User C code can still access shared memory, peripherals and watchdog registers directly. Keep those resources under supervisor ownership. The SDK default alarm pool is disabled so core1 delays and flash lockout timeouts can progress without interrupts on core0. Use short, time-based work in the hooks or an explicitly created alarm pool for user-owned timers.

From `firmware/`, build the [target ramp example](examples/target_ramp.c) using the same toolchain and SDK as the normal build:

```sh
.venv/bin/cmake -S . -B build/ramp -DPICO_SDK_PATH="$(pwd)/../../pico-sdk" \
  -DPD_USER_SOURCE="$(pwd)/examples/target_ramp.c"
.venv/bin/cmake --build build/ramp -j
```

Flash `build/ramp/general_pd.uf2`. With the hardware ready, send `MODE TEMP`, `TARGET 25`, then `RUN`. The example requests a 0.5 °C lower target every 10 seconds down to 20 °C when the active limits allow it. It checks that TEMP is armed before requesting any change. Use `-DPD_USER_SOURCE=/absolute/path/to/my_hooks.c` for your own program.

## USB programming and recovery

A blank RP2040/flash combination enters its ROM USB loader. Connect PROGRAM and copy **`general_pd.uf2`** onto the **RPI-RP2** USB drive. The ROM verifies/programs the UF2 and restarts the application. Later, `.venv/bin/python host/control.py boot` disables the converter and re-enters the same loader. Copy an updated UF2 to the drive. The generated UF2 preserves both profile sectors. A full flash erase removes the saved settings.

If the application cannot respond, short the **BOOTSEL** test pad to **GND** while releasing **MCU_RUN** reset or powering PROGRAM. This holds QSPI chip-select LOW through its 1k isolation resistor at reset. Release BOOTSEL when RPI-RP2 appears. SWDIO, SWCLK, MCU_RUN, 3V3-reference, and GND pads also support a Raspberry Pi Debug Probe or compatible SWD probe. Recovery pads are fitted copper features rather than buttons.

BOOT acknowledges over CDC, keeps GP2 and GP14 LOW, disables the application watchdog, and calls the RP2040 ROM USB loader.

## GPIO contract

The build's custom board header is `include/general_pd_rp2040.h`.

| Signal | RP2040 GPIO / physical pin |
|---|---|
| Output permission: HIGH grants, LOW/reset/Hi-Z disables | GP2 / 4 |
| Driver SC/OVP, active LOW | GP3 / 5 |
| RUN / FAULT LEDs, active HIGH | GP6 / 8; GP7 / 9 |
| HOT / COLD 1-Wire DATA | GP8 / 11; GP9 / 12 |
| FAN_TACH, open collector with 22 kΩ board pull-up to 3V3 | GP10 / 13 |
| TEC_DIR, LOW for cooling and HIGH for heating | GP11 / 14 |
| eFuse FLT, active LOW | GP12 / 15 |
| Converter enable readback | GP13 / 16 |
| Bridge enable, active HIGH | GP14 / 17 |
| I2C0 SDA / SCL, TPS55289 at 0x75 and HUSB238 at 0x08 | GP0 / 2; GP1 / 3 |
| Current ADC0, nominal 0.2 V/A | GP26 / 38 |
| Output ADC1, divider 100k/13k | GP27 / 39 |
| Qualified PD input ADC2, divider 150k/22k | GP28 / 40 |
| PROGRAM VBUS ADC3, divider 15k/20k | GP29 / 41 |
| USB DM / DP via 27 Ω | Dedicated pins 46 / 47 |
| SWCLK / SWDIO / MCU_RUN | Pins 24 / 25 / 26 |
| BOOTSEL through 1 kΩ | QSPI_SS, pin 56 |

RUN checks PD, fan and probe readiness, then enables the converter and verifies its settings by readback. FIXED ramps up from zero. TEMP drives it when heating or cooling is requested. A fault switches off both the converter and bridge. USB detach leaves an operating output running on PD.

Primary references: [official Pico SDK 2.2.0](https://github.com/raspberrypi/pico-sdk/tree/2.2.0), [RP2040 datasheet](https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf), [official hardware design guide](https://datasheets.raspberrypi.com/rp2040/hardware-design-with-rp2040.pdf), [ROM USB and scratch-register source](https://github.com/raspberrypi/pico-bootrom-rp2040/blob/ef22cd8ede5bc007f81d7f2416b48db90f313434/bootrom/bootrom_main.c), [watchdog source](https://github.com/raspberrypi/pico-sdk/blob/2.2.0/src/rp2_common/hardware_watchdog/watchdog.c), [TI converter datasheet](https://www.ti.com/lit/ds/symlink/tps55289.pdf), [Analog Devices DS18B20 datasheet](https://www.analog.com/media/en/technical-documentation/data-sheets/ds18b20.pdf). USB uses a development VID/PID. The firmware implements reversible voltage and current regulation with both probe cutoffs and fan supervision.
