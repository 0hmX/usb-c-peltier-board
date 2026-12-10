import { TLV3012BIDBVR } from "../../imports/TLV3012BIDBVR"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"

export function EnableReadback() {
  return <>
    <schematicsheet name="EN_READBACK" displayName="Converter EN readback" sheetIndex={15} />
    <group schSheetName="EN_READBACK">
      <schematictext text="GP13 reads the TPS55289 EN node through a 0.88 V threshold buffer." schX={0} schY={5} fontSize={0.3} />
    </group>
    <Resistor0603 name="R_EN_SENSE" resistance="100k" pcbX={8.5} pcbY={0.2} pcbRotation={90} schX={-5} schY={-1} schSheetName="EN_READBACK"
      manufacturerPartNumber="0603WAF1003T5E" supplierPartNumbers={{ jlcpcb: ["C25803"] }}
      connections={{ pin1: "net.DRIVER_ENABLE", pin2: "net.DRIVER_EN_SAMPLE" }} />
    <TLV3012BIDBVR name="U_EN_SENSE" pcbX={11.9} pcbY={0} pcbRotation={270} schX={0} schY={0} schSheetName="EN_READBACK"
      connections={{ pin1: "net.DRIVER_EN_SENSE", pin2: "net.GND", pin3: "net.DRIVER_EN_SAMPLE",
        pin4: "net.DRIVER_EN_THRESHOLD", pin5: "net.DRIVER_EN_REF", pin6: "net.CTRL_3V3" }} />
    <Resistor0603 name="R_EN_REF_TOP" resistance="100k" pcbX={12.05} pcbY={-1.40} pcbRotation={90} layer="bottom"
      schX={4.3} schY={-2} schSheetName="EN_READBACK"
      manufacturerPartNumber="0603WAF1003T5E" supplierPartNumbers={{ jlcpcb: ["C25803"] }}
      connections={{ pin1: "net.DRIVER_EN_REF", pin2: "net.DRIVER_EN_THRESHOLD" }} />
    <Resistor0603 name="R_EN_REF_BOTTOM" resistance="240k" pcbX={12.25} pcbY={-3.63} layer="bottom"
      schX={4.3} schY={-4.6} schSheetName="EN_READBACK"
      manufacturerPartNumber="0603WAF2403T5E" supplierPartNumbers={{ jlcpcb: ["C4197"] }}
      connections={{ pin1: "net.DRIVER_EN_THRESHOLD", pin2: "net.GND" }} />
    <Capacitor100nF name="C_EN_SENSE" maxVoltageRating="50V" pcbX={13.8} pcbY={2.8} schX={4} schY={0} schRotation={270}
      schSheetName="EN_READBACK" connections={{ pin1: "net.CTRL_3V3", pin2: "net.GND" }} />
    <trace from=".U_MCU > .pin16" to="net.DRIVER_EN_SENSE" />
  </>
}
