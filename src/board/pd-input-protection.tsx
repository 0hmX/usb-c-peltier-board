import { TPS26630RGER } from "../../imports/TPS26630RGER"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { CL10B103KB8NNNC as Capacitor10nF } from "../../imports/CL10B103KB8NNNC"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"

const sheet = "PD_PROTECTION"

export function PdInputProtection() {
  return <>
    <schematicsheet name={sheet} displayName="PD input overvoltage and current limit" sheetIndex={14} />
    {/* Keep the supply live at the initial 5 V contract so the PD controller can negotiate. */}
    <TPS26630RGER name="U_PD_EFUSE" pcbX={-32.2} pcbY={20.95} pcbRotation={90} layer="bottom"
      schX={0} schY={1} schWidth={2.245} schHeight={1.95} schSheetName={sheet}
      schPinArrangement={{ leftSide: [1, 2, 5, 6, 7], rightSide: [17, 18, 13, 14, 16], bottomSide: [8, 9, 10, 15, 25],
        topSide: [3, 4, 11, 12, 19, 20, 21, 22, 23, 24] }}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_SURGE_IN", pin5: "net.PD_SURGE_IN", pin6: "net.PD_UVLO_SET",
        pin7: "net.PD_OVP_SET", pin8: "net.GND", pin9: "net.PD_EFUSE_SLEW", pin10: "net.PD_EFUSE_ILIM",
        pin15: "net.GND", pin17: "net.VBUS_FUSED", pin18: "net.VBUS_FUSED", pin25: "net.GND" }}
      noConnect={["pin3", "pin4", "pin11", "pin12", "pin13", "pin14", "pin16", "pin19", "pin20", "pin21", "pin22", "pin23", "pin24"]} />
    <Resistor0603 name="R_PD_UVLO_HIGH" resistance="24.9k" manufacturerPartNumber="0603WAF2492T5E"
      supplierPartNumbers={{ jlcpcb: ["C25962"] }} pcbX={-29.1} pcbY={24.4}
      schX={-8} schY={-3} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_UVLO_SET" }} />
    <Resistor0603 name="R_PD_UVLO_LOW" resistance="10k" manufacturerPartNumber="0603WAF1002T5E"
      supplierPartNumbers={{ jlcpcb: ["C25804"] }} pcbX={-25.8} pcbY={25.95}
      schX={-8} schY={-5} schSheetName={sheet}
      connections={{ pin1: "net.PD_UVLO_SET", pin2: "net.GND" }} />
    <Resistor0603 name="R_PD_OVP_HIGH" resistance="182k" manufacturerPartNumber="0603WAF1823T5E"
      supplierPartNumbers={{ jlcpcb: ["C22894"] }} pcbX={-24.85} pcbY={24.85} pcbRotation={180} layer="bottom" schX={-8} schY={4} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_OVP_SET" }} />
    <Resistor0603 name="R_PD_OVP_LOW" resistance="10k" manufacturerPartNumber="0603WAF1002T5E"
      supplierPartNumbers={{ jlcpcb: ["C25804"] }} pcbX={-25.2} pcbY={21.95} pcbRotation={90} layer="bottom" schX={-4} schY={4} schSheetName={sheet}
      connections={{ pin1: "net.PD_OVP_SET", pin2: "net.GND" }} />
    <Resistor0603 name="R_PD_ILIM" resistance="4.02k" manufacturerPartNumber="RC0603FR-074K02L"
      supplierPartNumbers={{ jlcpcb: ["C141679"] }} pcbX={-22.25} pcbY={19.4} pcbRotation={90} layer="bottom"
      schX={3.8} schY={-4} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_EFUSE_ILIM", pin2: "net.GND" }} />
    <Capacitor10nF name="C_PD_EFUSE_SLEW" maxVoltageRating="50V" pcbX={-27.9} pcbY={21.6} pcbRotation={180} layer="bottom"
      schX={-2.7} schY={-5} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_EFUSE_SLEW", pin2: "net.GND" }} />
    <Capacitor100nF name="C_PD_SURGE_IN" maxVoltageRating="50V" pcbX={-32.6} pcbY={25.3} pcbRotation={0} layer="bottom"
      schX={-9} schY={0} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.GND" }} />
  </>
}
