import { TVS2200DRVR } from "../../imports/TVS2200DRVR"
import { TPS26630RGER } from "../../imports/TPS26630RGER"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { CL10B103KB8NNNC as Capacitor10nF } from "../../imports/CL10B103KB8NNNC"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"

const sheet = "PD_PROTECTION"

export function PdInputProtection() {
  return <>
    <schematicsheet name={sheet} displayName="PD input overvoltage and current limit" sheetIndex={2} />
    <group schSheetName={sheet}>
      <netlabel net="VBUS_FUSED" schX={3.1} schY={1.4} anchorSide="left" />
      <schematictext text="Undervoltage" schX={-10} schY={4.8} fontSize={0.28} />
      <schematictext text="Overvoltage" schX={-6} schY={4.8} fontSize={0.28} />
    </group>
    {/* Keep the supply live at the initial 5 V contract so the PD controller can negotiate. */}
    <TPS26630RGER name="U_PD_EFUSE" pcbX={-32.2} pcbY={20.95} pcbRotation={90} layer="bottom"
      schX={0} schY={1} schWidth={2.85} schHeight={1.95} schSheetName={sheet}
      schPinArrangement={{ leftSide: [1, 2, 5, 6, 7], rightSide: [17, 18, 13, 14, 16], bottomSide: [8, 9, 10, 15, 25],
        topSide: [3, 4, 11, 12, 19, 20, 21, 22, 23, 24] }}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_SURGE_IN", pin5: "net.PD_SURGE_IN", pin6: "net.PD_UVLO_SET",
        pin7: "net.PD_OVP_SET", pin8: "net.GND", pin9: "net.PD_EFUSE_SLEW", pin10: "net.PD_EFUSE_ILIM", pin11: "net.GND",
        pin14: "net.EFUSE_FLT", pin15: "net.GND", pin17: "net.VBUS_FUSED", pin18: "net.VBUS_FUSED", pin25: "net.GND" }}
      noConnect={["pin3", "pin4", "pin12", "pin13", "pin16", "pin19", "pin20", "pin21", "pin22", "pin23", "pin24"]} />
    <Resistor0603 name="R_EFUSE_FLT_PULLUP" resistance="10k" pcbX={-8.5} pcbY={-23} pcbRotation={90} layer="bottom"
      schX={7.5} schY={4.5} schRotation={270} schSheetName={sheet}
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.CTRL_3V3", pin2: "net.EFUSE_FLT" }} />
    <TVS2200DRVR name="D_FUSED_TVS" pcbX={-36.75} pcbY={18} pcbRotation={270} layer="bottom"
      schX={9.5} schY={-1.5} schWidth={1.865} schSheetName={sheet}
      schPinArrangement={{ leftSide: [4, 5, 6], rightSide: [1, 2, 3, 7] }}
      connections={{ pin1: "net.GND", pin2: "net.GND", pin3: "net.GND", pin7: "net.GND",
        pin4: "net.VBUS_FUSED", pin5: "net.VBUS_FUSED", pin6: "net.VBUS_FUSED" }} />
    <Resistor0603 name="R_PD_UVLO_HIGH" resistance="24.9k" manufacturerPartNumber="0603WAF2492T5E"
      supplierPartNumbers={{ jlcpcb: ["C25962"] }} pcbX={-29.1} pcbY={24.4}
      schX={-10} schY={1.6} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_UVLO_SET" }} />
    <Resistor0603 name="R_PD_UVLO_LOW" resistance="10k" manufacturerPartNumber="0603WAF1002T5E"
      supplierPartNumbers={{ jlcpcb: ["C25804"] }} pcbX={-25.8} pcbY={25.95}
      schX={-10} schY={-2.8} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_UVLO_SET", pin2: "net.GND" }} />
    <Resistor0603 name="R_PD_OVP_HIGH" resistance="182k" manufacturerPartNumber="0603WAF1823T5E"
      supplierPartNumbers={{ jlcpcb: ["C22894"] }} pcbX={-24.85} pcbY={24.85} pcbRotation={180} layer="bottom" schX={-6} schY={1.6} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.PD_OVP_SET" }} />
    <Resistor0603 name="R_PD_OVP_LOW" resistance="10k" manufacturerPartNumber="0603WAF1002T5E"
      supplierPartNumbers={{ jlcpcb: ["C25804"] }} pcbX={-25.2} pcbY={21.95} pcbRotation={90} layer="bottom" schX={-6} schY={-2.8} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_OVP_SET", pin2: "net.GND" }} />
    <Resistor0603 name="R_PD_ILIM" resistance="3.09k" manufacturerPartNumber="0603WAF3091T5E"
      supplierPartNumbers={{ jlcpcb: ["C22992"] }} pcbX={-22.25} pcbY={19.4} pcbRotation={90} layer="bottom"
      schX={3.8} schY={-4} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_EFUSE_ILIM", pin2: "net.GND" }} />
    <Capacitor10nF name="C_PD_EFUSE_SLEW" maxVoltageRating="50V" pcbX={-27.9} pcbY={21.6} pcbRotation={180} layer="bottom"
      schX={-2.7} schY={-5} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_EFUSE_SLEW", pin2: "net.GND" }} />
    <Capacitor100nF name="C_PD_SURGE_IN" maxVoltageRating="50V" pcbX={-32.6} pcbY={25.3} pcbRotation={0} layer="bottom"
      schX={-13} schY={1} schRotation={270} schSheetName={sheet}
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.GND" }} />
  </>
}
