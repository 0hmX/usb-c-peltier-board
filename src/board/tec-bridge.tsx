import { Fragment } from "react"
import { AO3400A } from "../../imports/AO3400A"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { CSD18504Q5A } from "../../imports/CSD18504Q5A"
import { SN74LVC1G3157DBVR } from "../../imports/SN74LVC1G3157DBVR"
import { VOM1271T } from "../../imports/VOM1271T"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"

const sheet = "TEC_BRIDGE"

const switches = [
  { name: "A_HIGH", drain: "TEC_POS", source: "TEC_A", command: "COOL", x: 5, y: 18.4, driverX: -8, driverY: 21.55, schX: -3.8, schY: 3.6 },
  { name: "A_LOW", drain: "TEC_A", source: "GND", command: "HEAT", x: 5, y: 25.8, driverX: -8, driverY: 29.5, schX: -3.8, schY: -3.6 },
  { name: "B_HIGH", drain: "TEC_POS", source: "TEC_B", command: "HEAT", x: 11.6, y: 18.4, driverX: -1, driverY: 21.55, schX: 4.8, schY: 3.6 },
  { name: "B_LOW", drain: "TEC_B", source: "GND", command: "COOL", x: 11.6, y: 25.8, driverX: -1, driverY: 29.5, schX: 4.8, schY: -3.6 },
] as const

export function TecBridge() {
  return <>
    <schematicsheet name={sheet} displayName="Static TEC polarity bridge" sheetIndex={4} />
    <schematicsheet name="TEC_DIRECTION" displayName="TEC direction and enable" sheetIndex={5} />
    <group schSheetName={sheet}>
      <schematictext text="Select polarity while the bridge is disabled and TEC current is zero." schX={0} schY={8} fontSize={0.3} />
    </group>
    <SN74LVC1G3157DBVR name="U_TEC_DIR" pcbX={-16.9} pcbY={19.5} layer="bottom" schX={0} schY={2}
      schSheetName="TEC_DIRECTION" schWidth={2.1}
      schPinArrangement={{ leftSide: [4, 6], rightSide: [3, 1], topSide: [5], bottomSide: [2] }}
      connections={{ pin1: "net.TEC_HEAT", pin2: "net.GND", pin3: "net.TEC_COOL",
        pin4: "net.BRIDGE_EN", pin5: "net.CTRL_3V3", pin6: "net.TEC_DIR" }} />
    <Capacitor100nF name="C_TEC_DIR" maxVoltageRating="50V" pcbX={-15} pcbY={16.25} layer="bottom"
      schX={0} schY={6} schSheetName="TEC_DIRECTION" connections={{ pin1: "net.CTRL_3V3", pin2: "net.GND" }} />
    <Resistor0603 name="R_TEC_DIR_OFF" resistance="10k" pcbX={-18.7} pcbY={22.45} layer="bottom"
      schX={-6} schY={1} schSheetName="TEC_DIRECTION"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.TEC_DIR", pin2: "net.GND" }} />
    <Resistor0603 name="R_BRIDGE_EN_OFF" resistance="10k" pcbX={-17.6} pcbY={14.2} layer="bottom"
      schX={-6} schY={4} schSheetName="TEC_DIRECTION"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.BRIDGE_EN", pin2: "net.GND" }} />
    {(["COOL", "HEAT"] as const).map((mode, index) => {
      const y = 4 - 5 * index
      return <Fragment key={mode}>
        <AO3400A name={`Q_${mode}_LED`} pcbX={-14.4 - 6 * index} pcbY={26} layer="bottom"
          schX={8} schY={y} schSheetName="TEC_DIRECTION"
          connections={{ pin1: `net.TEC_${mode}`, pin2: "net.GND", pin3: `net.TEC_${mode}_LED_K` }} />
        <Resistor0603 name={`R_${mode}_LED_OFF`} resistance="10k" pcbX={-14.5 - 6 * index} pcbY={30.3}
          layer="bottom" schX={6} schY={y - 2} schSheetName="TEC_DIRECTION"
          manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
          connections={{ pin1: `net.TEC_${mode}`, pin2: "net.GND" }} />
      </Fragment>
    })}
    {switches.map(({ name, drain, source, command, x, y, driverX, driverY, schX, schY }) => {
      const gateRight = name.startsWith("B")
      const side = gateRight ? 1 : -1
      return <Fragment key={name}>
        <CSD18504Q5A name={`Q_TEC_${name}`} pcbX={x} pcbY={y} pcbRotation={180} layer="bottom"
          schX={schX} schY={schY} schSheetName={sheet} gateRight={gateRight}
          connections={{ pin1: `net.${source}`, pin2: `net.${source}`, pin3: `net.${source}`,
            pin4: `net.TEC_GATE_${name}`, pin5: `net.${drain}`, pin6: `net.${drain}`,
            pin7: `net.${drain}`, pin8: `net.${drain}`, pin9: `net.${drain}` }} />
        <VOM1271T name={`U_TEC_${name}`} pcbX={driverX} pcbY={driverY} layer="bottom"
          schX={schX + 4.4 * side} schY={schY} schSheetName={sheet} schWidth={2.3}
          schPinArrangement={gateRight ? { leftSide: [4, 3], rightSide: [1, 2] } : { leftSide: [1, 2], rightSide: [4, 3] }}
          connections={{ pin1: `net.TEC_LED_${name}`, pin2: `net.TEC_${command}_LED_K`,
            pin3: `net.${source}`, pin4: `net.TEC_GATE_${name}` }} />
        <Resistor0603 name={`R_TEC_LED_${name}`} resistance="270" pcbX={driverX - 3.5} pcbY={driverY - 2.3} pcbRotation={90} layer="bottom"
          schX={schX + 7.5 * side} schY={schY + 1.8} schSheetName={sheet}
          manufacturerPartNumber="0603WAF2700T5E" supplierPartNumbers={{ jlcpcb: ["C22966"] }}
          connections={{ pin1: "net.LOGIC_5V", pin2: `net.TEC_LED_${name}` }} />
      </Fragment>
    })}
  </>
}
