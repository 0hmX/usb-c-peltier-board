# Rev-2 Control PCB

Build the standalone board with `bunx --no-install tsci build rev2/control/index.tsx --disable-parts-engine --ignore-routing-drc`. The root entry builds rev-1. Run `bun rev2/control/rebind-routing.tsx` after editing saved routes or after a schematic change shifts source IDs. Verify the result with `bun test tests/rev2-control.test.tsx tests/rev2-control-routing.test.tsx`.

## Routing status

Draft copper has two open RP2040 connections at pin 8 `LED_RUN_DRIVE` and pin 31 `MCU_INTERLOCK_OK_N`. Complete these before fabrication. Pin 50 reaches its 100 nF DVDD capacitor on the top layer. QSPI SD3 uses L3 between short top-layer escapes.

Native DRC uses each circular keepout’s bounding square when checking traces. The board test checks copper against the circular mounting clearance. See the [TSX reproduction](../../experiments/circular-keepout-trace.tsx) for [tscircuit/checks](https://github.com/tscircuit/checks).

## Stack and panel orientation

The 44 × 42 mm module shares the Power and Sensor panel stack. Specify **JLC041621-7628**, nominally 1.6 mm, with 2 oz outer and 1 oz inner copper. L2 is ground. L3 carries local signal and power routes and a ground reference under the USB-C bottom-side crossover. The three Ø3.2 mm non-plated mounts have at least Ø7.5 mm of copper clearance on all layers. All copper is set back at least 1 mm from the outline.

The bottom-mounted USB PROGRAM receptacle opens to the right. Allow clearance below the board for the plug and shell support near H2. The vertical JST PAD link sits on the left facing Power. Both JST SH ports open to the exposed right edge, with the strip port below the expansion port. Loop the strip cable toward the module below. STOP and THERMOSTAT mate vertically at the lower left. Each accepts a removable shorting plug when its external contact is absent. Keep the solder bypasses open by default. [Panel and harness architecture](../../docs/rev2/architecture.md#breakaway-panel)

## USB and clock

The uniform top-layer USB runs target 90 Ω differential with 0.240 mm copper and 0.200 mm edge gap over L2. The adjacent-layer distance is 0.203 mm with Er 4.4 in the specified stack. Component escapes, the USB switch and ESD package, and the USB-C crossover have local geometry changes. Verify the finished stack, etch compensation and 90 Ω tolerance with the fabricator. [Rev-1 impedance basis](../../docs/pcb-fabrication.md#usb-differential-pair)

The four Ø0.30 mm drills under the RP2040 exposed ground pad require epoxy fill, planarization and copper caps. In the board frame, each combination of x = −1.70 or −0.30 mm and y = −2.70 or −1.30 mm identifies one of these vias. Tent the remaining vias on both sides. Keep the 12 MHz crystal and its load network on the component side, using short routes without layer transitions.

Hardware is untested. Check USB CDC and UF2 in both plug orientations, PROGRAM/AUX switchover, installed cable clearance, and the STOP/thermostat loop on the assembled module.
