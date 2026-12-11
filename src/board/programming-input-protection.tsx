import { SMF6_0A } from "../../imports/SMF6_0A"
import { TPS259474ARPWR } from "../../imports/TPS259474ARPWR"
import { BZT52C5V1S } from "../../imports/BZT52C5V1S"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"

const programProtectionSheet = "PROGRAM_PROTECTION"

export function ProgrammingInputProtection({ compactSchematic = false }: { compactSchematic?: boolean } = {}) {
  return <>
    <schematicsheet name={programProtectionSheet} displayName="USB PROGRAM input protection" sheetIndex={11} />
    <TPS259474ARPWR name="U_PROGRAM_OVP" pcbX={-29} pcbY={-13.2} pcbRotation={90} layer="bottom"
      schX={0} schY={1} schWidth={compactSchematic ? 1.954 : 1.865} schHeight={1.17} schSheetName={programProtectionSheet}
      schPinArrangement={{ leftSide: [5, 1, 2], rightSide: [6, 9, 3], bottomSide: [4, 8, 7, 10] }}
      connections={{ pin1: "net.PROGRAM_OVP_EN", pin2: "net.PROGRAM_OVLO", pin4: "net.GND",
        pin5: "net.PROGRAM_VBUS_RAW", pin6: "net.PROGRAM_VBUS", pin8: "net.GND", pin9: "net.PROGRAM_ILIM" }}
      noConnect={["pin3", "pin7", "pin10"]} />
    <Capacitor100nF name="C_PROGRAM_RAW" maxVoltageRating="50V" pcbX={-31.9} pcbY={-13.55} pcbRotation={0} layer="bottom"
      schX={-9} schY={2} schRotation={270} schSheetName={programProtectionSheet}
      connections={{ pin1: "net.PROGRAM_VBUS_RAW", pin2: "net.GND" }} />
    <SMF6_0A name="D_PROGRAM_TVS" pcbX={-35.75} pcbY={-17.75} layer="bottom"
      schX={-11} schY={2} schRotation={90} schSheetName={programProtectionSheet}
      connections={{ pin1: "net.PROGRAM_VBUS_RAW", pin2: "net.GND" }} />
    <Resistor0603 name="R_PROGRAM_OVP_EN" resistance="360k" pcbX={-29.8} pcbY={-9.5} pcbRotation={0} layer="bottom"
      schX={-9} schY={-1} schRotation={compactSchematic ? 270 : 0} schSheetName={programProtectionSheet}
      manufacturerPartNumber="0603WAF3603T5E" supplierPartNumbers={{ jlcpcb: ["C23146"] }}
      connections={{ pin1: "net.PROGRAM_VBUS_RAW", pin2: "net.PROGRAM_OVP_EN" }} />
    <BZT52C5V1S name="D_PROGRAM_OVP_EN" pcbX={-29.7} pcbY={-6.6} pcbRotation={90} layer="bottom"
      schX={-5.8} schY={-2} schRotation={270} schSheetName={programProtectionSheet}
      connections={{ pin1: "net.PROGRAM_OVP_EN", pin2: "net.GND" }} />
    <Resistor0603 name="R_PROGRAM_OVLO_TOP" resistance="35.7k" pcbX={-27.4} pcbY={-9.25} pcbRotation={90} layer="bottom"
      schX={-7} schY={5} schRotation={compactSchematic ? 270 : 0} schSheetName={programProtectionSheet}
      manufacturerPartNumber="RT0603BRE0735K7L" supplierPartNumbers={{ jlcpcb: ["C326749"] }}
      connections={{ pin1: "net.PROGRAM_VBUS_RAW", pin2: "net.PROGRAM_OVLO" }} />
    <Resistor0603 name="R_PROGRAM_OVLO_BOTTOM" resistance="10k" pcbX={-27.25} pcbY={-6.05} pcbRotation={0} layer="bottom"
      schX={-3.8} schY={5} schRotation={270} schSheetName={programProtectionSheet}
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.PROGRAM_OVLO", pin2: "net.GND" }} />
    <Resistor0603 name="R_PROGRAM_ILIM" resistance="5.1k" pcbX={-27.5} pcbY={-16.8} pcbRotation={90} layer="bottom"
      schX={5} schY={-1} schRotation={270} schSheetName={programProtectionSheet}
      manufacturerPartNumber="0603WAF5101T5E" supplierPartNumbers={{ jlcpcb: ["C23186"] }}
      connections={{ pin1: "net.PROGRAM_ILIM", pin2: "net.GND" }} />
  </>
}
