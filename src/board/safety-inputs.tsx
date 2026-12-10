import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { B2B_XH_A_LF__SN_ as InterlockHeader } from "../../imports/B2B_XH_A_LF__SN_"
import { BAT54C_215 } from "../../imports/BAT54C_215"
import { PESD5V0S2BT_215 } from "../../imports/PESD5V0S2BT_215"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"
import { MMBT3904_RANGE_100_300_ } from "../parts/C20526"

export function SafetyInputs() {
  return <>
    <schematicsheet name="SAFETY" displayName="Hardware STOP and thermal interlock" sheetIndex={10} />
    <group schSheetName="SAFETY">
      <schematictext text="NC STOP and NC hot-side thermostat in series" schX={-8} schY={8.5} fontSize={0.3} />
      <schematictext text="Open loop clamps EN low even with GP2 high or CTRL_3V3 off." schX={-5} schY={7.5} fontSize={0.24} />
      <schematictext text="GP11: open = high, closed = low" schX={5} schY={6.4} fontSize={0.24} />
    </group>
    <InterlockHeader name="J_STOP" pcbX={-14.5} pcbY={-32.4} schX={-11} schY={0} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_LOOP", pin2: "net.INTERLOCK_RETURN" }} />
    <InterlockHeader name="J_THERMO" pcbX={-5} pcbY={-31.5} schX={-10.5} schY={-3.5} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_RETURN", pin2: "net.GND" }} />
    <PESD5V0S2BT_215 name="D_INTERLOCK_ESD" pcbX={-21.4} pcbY={-30.5} schX={-5.8} schY={-3.5} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_LOOP", pin2: "net.INTERLOCK_RETURN", pin3: "net.GND" }} />
    <Resistor0603 name="R_INTERLOCK_WET" resistance="680" pcbX={-14.3} pcbY={-27.1}
      schX={-9} schY={4} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF6800T5E" supplierPartNumbers={{ jlcpcb: ["C23228"] }}
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.INTERLOCK_LOOP" }} />

    {/* Both anodes are pulled low by the closed NC loop. The two diode
        junctions let GPIO11 and the VBUS-biased hardware clamp work independently. */}
    <BAT54C_215 name="D_INTERLOCK_ISOLATE" pcbX={-22.5} pcbY={-34.5}
      schX={-3} schY={0} schSheetName="SAFETY"
      schPinArrangement={{ rightSide: [1, 2], leftSide: [3] }}
      connections={{ pin1: "net.INTERLOCK_BASE", pin2: "net.INTERLOCK_SENSE", pin3: "net.INTERLOCK_LOOP" }} />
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
    <Capacitor100nF name="C_INTERLOCK_SENSE" maxVoltageRating="50V" pcbX={-3.4} pcbY={-21} pcbRotation={270}
      schX={11.5} schY={-4} schRotation={270} schSheetName="SAFETY"
      connections={{ pin1: "net.INTERLOCK_OK", pin2: "net.GND" }} />
    <Resistor0603 name="R_INTERLOCK_PULLUP" resistance="10k" pcbX={-7.6} pcbY={-25.45}
      schX={7.8} schY={-0.5} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.CTRL_3V3", pin2: "net.INTERLOCK_OK" }} />
  </>
}
