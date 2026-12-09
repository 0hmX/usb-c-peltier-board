import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { TS_1187A_B_A_B } from "../../imports/TS_1187A_B_A_B"

export function SafetyInputs() {
  return <>
    <schematicsheet name="SAFETY" displayName="STOP input" sheetIndex={10} />
    <Resistor0603 name="R_STOP_PULLUP" resistance="10k" pcbX={-6.9} pcbY={-27}
      schX={5} schY={6} schRotation={270} schSheetName="SAFETY"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.CTRL_3V3", pin2: "net.STOP_N" }} />
    <TS_1187A_B_A_B name="SW_STOP" pcbX={-5.9} pcbY={-31.2} schX={5} schY={1} schSheetName="SAFETY"
      connections={{ pin1: "net.STOP_N", pin2: "net.STOP_N", pin3: "net.GND", pin4: "net.GND" }} />
  </>
}
