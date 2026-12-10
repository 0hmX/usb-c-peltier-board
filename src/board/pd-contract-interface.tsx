import type { ResistorProps } from "@tscircuit/props"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { TS5A23166DCUR } from "../../imports/TS5A23166DCUR"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"

const sheet = "PD_CONTRACT"
const strap = {
  resistance: "5.1k", manufacturerPartNumber: "0603WAF5101T5E",
  supplierPartNumbers: { jlcpcb: ["C23186"] },
  layer: "bottom", pcbRotation: 90, schRotation: 270, schSheetName: sheet,
} satisfies Partial<ResistorProps>

export function PdContractInterface() {
  return <>
    <schematicsheet name={sheet} displayName="PD contract straps and host interface" sheetIndex={16} />
    <Resistor0603 {...strap} name="R_PD_VBUS_MIN_TOP" pcbX={-19} pcbY={15.95} schX={-8} schY={3}
      connections={{ pin1: "net.PD_3V3", pin2: "net.PD_VBUS_MIN" }} />
    <Resistor0603 {...strap} name="R_PD_VBUS_MIN_BOTTOM" pcbX={-19} pcbY={12.95} schX={-8} schY={0}
      connections={{ pin1: "net.PD_VBUS_MIN", pin2: "net.GND" }} />
    <Resistor0603 {...strap} name="R_PD_ISNK_COARSE_TOP" pcbX={-16.2} pcbY={21.45} schX={-3} schY={3}
      connections={{ pin1: "net.PD_3V3", pin2: "net.PD_ISNK_COARSE" }} />
    <Resistor0603 {...strap} name="R_PD_ISNK_COARSE_BOTTOM" pcbX={-16.2} pcbY={18.45} schX={-3} schY={0}
      connections={{ pin1: "net.PD_ISNK_COARSE", pin2: "net.GND" }} />
    {/* LOGIC_5V powers the switch. PD_3V3 drives only the high-impedance
        enables, so the HPI is isolated when only PROGRAM is connected. */}
    <TS5A23166DCUR name="U_PD_HPI_SWITCH" pcbX={-21.2} pcbY={24.3} pcbRotation={90} layer="bottom"
      schX={5} schY={1.5} schWidth={1.79} schHeight={1.3} schSheetName={sheet}
      schPinArrangement={{ leftSide: [1, 5], rightSide: [2, 6], topSide: [8, 7, 3], bottomSide: [4] }}
      connections={{ pin1: "net.PD_HPI_SDA", pin2: "net.I2C_SDA", pin3: "net.PD_3V3", pin4: "net.GND",
        pin5: "net.PD_HPI_SCL", pin6: "net.I2C_SCL", pin7: "net.PD_3V3", pin8: "net.LOGIC_5V" }} />
    <group schSheetName={sheet}>
      <netlabel net="PD_3V3" connection=".U_PD_HPI_SWITCH > .pin7" schX={5.65} schY={3.3} anchorSide="bottom" />
    </group>
    <Capacitor100nF name="C_PD_HPI_SWITCH" maxVoltageRating="50V" pcbX={-18.2} pcbY={26.5} pcbRotation={180} layer="bottom"
      schX={10} schY={1.5} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.GND" }} />
  </>
}
