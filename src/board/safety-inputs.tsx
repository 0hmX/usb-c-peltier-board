import { AO3400A } from "../../imports/AO3400A"
import { BAT54WS } from "../../imports/BAT54WS"
import { TMP709AIDBVR } from "../../imports/TMP709AIDBVR"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { B2B_XH_A_LF__SN_ as InterlockHeader } from "../../imports/B2B_XH_A_LF__SN_"
import { BAT54C_215 } from "../../imports/BAT54C_215"
import { PESD5V0S2BT_215 } from "../../imports/PESD5V0S2BT_215"
import { CL10B103KB8NNNC as Capacitor10nF } from "../../imports/CL10B103KB8NNNC"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"
import { MMBT3904_RANGE_100_300_ } from "../parts/C20526"

export function SafetyInputs() {
  return <>
    <schematicsheet name="SAFETY" displayName="Hardware STOP and thermal interlock" sheetIndex={10} />
    <group schSheetName="SAFETY">
      <schematictext text="STOP, hot-side thermostat and board thermal switch in series" schX={-8} schY={8.5} fontSize={0.3} />
      <schematictext text="Open loop clamps EN low even with GP2 high or CTRL_3V3 off." schX={-5} schY={7.5} fontSize={0.24} />
      <schematictext text="GP11: open = high, closed = low" schX={5} schY={6.4} fontSize={0.24} />
    </group>
    <InterlockHeader name="J_STOP" pcbX={-14.5} pcbY={-32.4} schX={-11} schY={0} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_LOOP", pin2: "net.INTERLOCK_RETURN" }} />
    <InterlockHeader name="J_THERMO" pcbX={-5} pcbY={-31.5} schX={-10.5} schY={-3.5} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_RETURN", pin2: "net.INTERLOCK_THERMO_RETURN" }} />
    <PESD5V0S2BT_215 name="D_INTERLOCK_ESD" pcbX={-21.4} pcbY={-30.5} schX={-5.8} schY={-3.5} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_LOOP", pin2: "net.INTERLOCK_RETURN", pin3: "net.GND" }} />
    <Resistor0603 name="R_INTERLOCK_WET" resistance="680" pcbX={-14.3} pcbY={-27.1}
      schX={-9} schY={4} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF6800T5E" supplierPartNumbers={{ jlcpcb: ["C23228"] }}
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.INTERLOCK_LOOP" }} />

    <PESD5V0S2BT_215 name="D_THERMO_ESD" pcbX={-7.85} pcbY={-22.78} pcbRotation={180}
      schX={-11.2} schY={-7.4} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_THERMO_RETURN", pin3: "net.GND" }} noConnect={["pin2"]} />
    <Resistor0603 name="R_INTERLOCK_RECEIVE" resistance="1k" pcbX={-4.9} pcbY={-34} pcbRotation={180} layer="bottom"
      schX={-3} schY={-3.2} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_THERMO_RETURN", pin2: "net.INTERLOCK_LIMITED" }} />
    <AO3400A name="Q_THERM_SERIES" pcbX={-1.5} pcbY={-34.5} pcbRotation={180} layer="bottom"
      schX={2} schY={-5.3} schSheetName="SAFETY"
      connections={{ pin1: "net.BOARD_THERM_GATE", pin2: "net.INTERLOCK_RECEIVE", pin3: "net.INTERLOCK_LIMITED" }} />
    <Resistor0603 name="R_THERM_GATE_OFF" resistance="100k" pcbX={5.8} pcbY={-36.95} pcbRotation={0} layer="bottom"
      schX={2} schY={-8} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF1003T5E" supplierPartNumbers={{ jlcpcb: ["C25803"] }}
      connections={{ pin1: "net.BOARD_THERM_GATE", pin2: "net.GND" }} />
    <Resistor0603 name="R_THERM_GATE_FILTER" resistance="1k" pcbX={8.55} pcbY={-35} pcbRotation={180} layer="bottom"
      schX={2} schY={-2.95} schSheetName="SAFETY"
      connections={{ pin1: "net.BOARD_THERM_OK", pin2: "net.BOARD_THERM_GATE" }} />
    <Capacitor10nF name="C_THERM_GATE" maxVoltageRating="50V" pcbX={5.6} pcbY={-34.05} pcbRotation={180} layer="bottom"
      schX={5.6} schY={-8} schRotation={270} schSheetName="SAFETY"
      connections={{ pin1: "net.BOARD_THERM_GATE", pin2: "net.GND" }} />
    {/* GP14 can only sink the gate of the series interrupt. The diode blocks
        sourcing gate current even if the test MOSFET's gate shorts to its drain. */}
    <AO3400A name="Q_LOOP_TEST" pcbX={10} pcbY={-34.5}
      schX={9.5} schY={-1.5} schSheetName="BOARD_THERM"
      connections={{ pin1: "net.LOOP_TEST", pin2: "net.GND", pin3: "net.LOOP_TEST_DRAIN" }} />
    <BAT54WS name="D_LOOP_TEST" pcbX={7.85} pcbY={-37.42} pcbRotation={180}
      schX={6} schY={-1.5} schRotation={180} schSheetName="BOARD_THERM"
      connections={{ pin1: "net.LOOP_TEST_DRAIN", pin2: "net.BOARD_THERM_GATE" }} />
    <Resistor0603 name="R_LOOP_TEST_OFF" resistance="100k" pcbX={9} pcbY={-31}
      schX={10.5} schY={-4.6} schRotation={270} schSheetName="BOARD_THERM"
      manufacturerPartNumber="0603WAF1003T5E" supplierPartNumbers={{ jlcpcb: ["C25803"] }}
      connections={{ pin1: "net.LOOP_TEST", pin2: "net.GND" }} />
    <MMBT3904_RANGE_100_300_ name="Q_LOOP_OK" pcbX={2.25} pcbY={-34.75} pcbRotation={0} layer="bottom"
      schX={7.8} schY={-5.6} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_RECEIVE", pin2: "net.GND", pin3: "net.INTERLOCK_CLOSED_N" }} />
    <Resistor0603 name="R_LOOP_BASE_OFF" resistance="2.2k" pcbX={1.32} pcbY={-34.48}
      schX={8.2} schY={-8} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF2201T5E" supplierPartNumbers={{ jlcpcb: ["C4190"] }}
      connections={{ pin1: "net.INTERLOCK_RECEIVE", pin2: "net.GND" }} />
    <Resistor0603 name="R_INTERLOCK_KILL_OFF" resistance="100k" pcbX={-11.25} pcbY={-36} pcbRotation={90} layer="bottom"
      schX={9} schY={2.4} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF1003T5E" supplierPartNumbers={{ jlcpcb: ["C25803"] }}
      connections={{ pin1: "net.INTERLOCK_BASE", pin2: "net.GND" }} />

    <schematicsheet name="BOARD_THERM" displayName="Board thermal cutoff" sheetIndex={12} />
    <TMP709AIDBVR name="U_BOARD_TEMP" pcbX={-9.75} pcbY={19} pcbRotation={270} schX={0} schY={0} schSheetName="BOARD_THERM"
      connections={{ pin1: "net.BOARD_THERM_SET", pin2: "net.GND", pin3: "net.BOARD_THERM_OK",
        pin4: "net.LOGIC_5V", pin5: "net.LOGIC_5V" }} />
    <Resistor0603 name="R_BOARD_THERM_SET" resistance="30k" pcbX={-13} pcbY={17} pcbRotation={180}
      schX={-5} schY={-2.2} schRotation={270} schSheetName="BOARD_THERM"
      manufacturerPartNumber="0603WAF3002T5E" supplierPartNumbers={{ jlcpcb: ["C22984"] }}
      connections={{ pin1: "net.BOARD_THERM_SET", pin2: "net.GND" }} />
    <Resistor0603 name="R_BOARD_THERM_PULLUP" resistance="10k" pcbX={-9.75} pcbY={22} pcbRotation={0}
      schX={5} schY={3} schRotation={270} schSheetName="BOARD_THERM"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.BOARD_THERM_OK" }} />
    <Capacitor100nF name="C_BOARD_THERM" maxVoltageRating="50V" pcbX={-12.25} pcbY={21.75} pcbRotation={90}
      schX={-4.9} schY={3} schRotation={270} schSheetName="BOARD_THERM"
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.GND" }} />

    {/* Loop current turns on Q_LOOP_OK and sinks both diode anodes.
        The junctions isolate GPIO11 from the VBUS-biased hardware clamp. */}
    <BAT54C_215 name="D_INTERLOCK_ISOLATE" pcbX={-22.5} pcbY={-34.5}
      schX={-3} schY={0} schSheetName="SAFETY"
      schPinArrangement={{ rightSide: [1, 2], leftSide: [3] }}
      connections={{ pin1: "net.INTERLOCK_BASE", pin2: "net.INTERLOCK_SENSE", pin3: "net.INTERLOCK_CLOSED_N" }} />
    <Resistor0603 name="R_INTERLOCK_BIAS" resistance="47k" pcbX={-8.8} pcbY={-34.65} layer="bottom"
      schX={2} schY={4} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF4702T5E" supplierPartNumbers={{ jlcpcb: ["C25819"] }}
      connections={{ pin1: "net.VBUS_QUALIFIED", pin2: "net.INTERLOCK_BASE" }} />
    <MMBT3904_RANGE_100_300_ name="Q_INTERLOCK_KILL" pcbX={-9.5} pcbY={-32.2} layer="bottom"
      schX={5} schY={1.4} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_BASE", pin2: "net.GND", pin3: "net.DRIVER_ENABLE" }} />
    <Resistor0603 name="R_INTERLOCK_SENSE" resistance="1k" pcbX={1.25} pcbY={-31.25} pcbRotation={180}
      schX={2} schY={-2} schRotation={180} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_OK", pin2: "net.INTERLOCK_SENSE" }} />
    <Capacitor100nF name="C_INTERLOCK_SENSE" maxVoltageRating="50V" pcbX={-3.595} pcbY={-21} pcbRotation={270}
      schX={11.5} schY={-4} schRotation={270} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_OK", pin2: "net.GND" }} />
    <Resistor0603 name="R_INTERLOCK_PULLUP" resistance="10k" pcbX={-7.6} pcbY={-25.45}
      schX={7.8} schY={-0.5} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.CTRL_3V3", pin2: "net.INTERLOCK_SENSE" }} />
  </>
}
