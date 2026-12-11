import { BZT52C12S } from "../../imports/BZT52C12S"
import { A_1812L050_30PR } from "../../imports/A_1812L050_30PR"
import { CL10B103KB8NNNC } from "../../imports/CL10B103KB8NNNC"
import { MMBT3904_RANGE_100_300_ } from "../parts/C20526"
import { BAT54W } from "../../imports/BAT54W"
import { PESD15VL1BA } from "../../imports/PESD15VL1BA"
import { LMR50410XDBVR } from "../../imports/LMR50410XDBVR"
import { connectorPlacements } from "../assembly/connector-placement"
import { SWPA8040S330MT } from "../../imports/SWPA8040S330MT"
import { A_470531000 as PcFanHeader } from "../../imports/A_470531000"
import { GRJ32ER71H106KE11L as Capacitor10uF50V } from "../../imports/GRJ32ER71H106KE11L"
import { GRM32ER71E226KE15L as Capacitor22uF25V } from "../../imports/GRM32ER71E226KE15L"
import { CC0603KRX7R9BB104 as Capacitor100nF50V } from "../parts/C14663"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { FanRouting } from "./fan-routing"

// TI LMR50410: 1 V feedback reference, 700 kHz, internal compensation,
// synchronous rectification and 1.8 ms typical soft-start. The 33 uH filter
// follows TI's 12 V example (datasheet table 9-1); 110k / 10k gives 12 V.
// https://www.ti.com/lit/ds/symlink/lmr50410.pdf
// Fan budget is 0.30 A continuous. The F_FAN derating table gives 0.37 A
// holding current at 60 °C local ambient.
export function FanPowerBlock() {
  return <>
    <group name="FAN_NOTES" schSheetName="FAN" schX={0} schY={0}>
      <schematictext text="Qualified 20 V PD → fixed 12 V fan supply" schX={3} schY={4} fontSize={0.3} />
      <schematictext text="700 kHz synchronous buck / 1 A regulator" schX={-0.8} schY={3.1} fontSize={0.25} />
      <schematictext text="12 V / 0.30 A fan budget" schX={10} schY={3} fontSize={0.25} />
      <schematictext text="1 V × (1 + 110k / 10k) = 12 V" schX={5} schY={-5} fontSize={0.25} />
      <schematictext text="Fan stays powered when TEC is off" schX={0} schY={-5.8} fontSize={0.25} />
      <schematictext text="Open PWM (pin 4) → full speed" schX={10} schY={-2} fontSize={0.25} />
      <netlabel net="GND" connectsTo=".U_FAN > .pin2" schX={0} schY={-0.9} anchorSide="top" />
      <netlabel net="GND" connectsTo=".C_FAN_IN > .pin2" schX={-5} schY={-0.4} anchorSide="top" />
      <netlabel net="GND" connectsTo=".C_FAN_IN_HF > .pin2" schX={-2.8} schY={-0.4} anchorSide="top" />
      <netlabel net="GND" connectsTo=".C_FAN_OUT1 > .pin2" schX={6} schY={-0.6} anchorSide="top" />
      <netlabel net="GND" connectsTo=".C_FAN_OUT2 > .pin2" schX={8.2} schY={-0.6} anchorSide="top" />
      <netlabel net="GND" connectsTo=".R_FAN_FB_BOTTOM > .pin2" schX={4.5} schY={-4.2} anchorSide="top" />
      <netlabel net="GND" connectsTo=".J_FAN > .pin1" schX={10.5} schY={0.2} anchorSide="top" />
      <netlabel net="FAN_BOOT" connectsTo={[".U_FAN > .pin1", ".C_FAN_BOOT > .pin1"]} inline />
    </group>
    {/* Fan power remains on while qualified PD is present, including TEC Off.
        It is independent of the variable TEC output. */}
    <LMR50410XDBVR name="U_FAN" schX={0} schY={1} schRotation={0} pcbX={-29} pcbY={-0.29999999999999716} pcbRotation={180} schSheetName="FAN" schWidth={1.675} schHeight={1.885}
      connections={{ pin1: "net.FAN_BOOT", pin2: "net.GND", pin3: "net.FAN_FB",
        pin4: "net.VBUS_QUALIFIED", pin5: "net.VBUS_QUALIFIED", pin6: "net.FAN_SW" }} />
    <SWPA8040S330MT name="L_FAN" schX={4} schY={1.7} schRotation={0} pcbX={-21.3} pcbY={-1.2999999999999972} schSheetName="FAN"
      connections={{ pin1: "net.FAN_SW", pin2: "net.FAN_12V" }} />
    <Capacitor10uF50V name="C_FAN_IN" schX={-5} schY={0.5} schRotation={270} maxVoltageRating="50V" pcbX={-34.1} pcbY={-0.29999999999999716} pcbRotation={90} schSheetName="FAN"
      connections={{ pin1: "net.VBUS_QUALIFIED", pin2: "net.GND" }} />
    <Capacitor100nF50V name="C_FAN_IN_HF" schX={-2.8} schY={0.5} schRotation={270} maxVoltageRating="50V" pcbX={-31.5} pcbY={-0.29999999999999716} pcbRotation={90} schSheetName="FAN"
      connections={{ pin1: "net.VBUS_QUALIFIED", pin2: "net.GND" }} />
    <Capacitor100nF50V name="C_FAN_BOOT" schX={2.4} schY={2.4} schRotation={0} maxVoltageRating="50V" pcbX={-26.5} pcbY={-0.19999999999999574} pcbRotation={270} schSheetName="FAN"
      connections={{ pin1: "net.FAN_BOOT", pin2: "net.FAN_SW" }} />
    <Capacitor22uF25V name="C_FAN_OUT1" schX={6} schY={0.3} schRotation={270} maxVoltageRating="25V" pcbX={-14.2} pcbY={1.4000000000000057} schSheetName="FAN"
      connections={{ pin1: "net.FAN_12V", pin2: "net.GND" }} />
    <Capacitor22uF25V name="C_FAN_OUT2" schX={8.2} schY={0.3} schRotation={270} maxVoltageRating="25V" pcbX={-14.2} pcbY={-3.6999999999999957} schSheetName="FAN"
      connections={{ pin1: "net.FAN_12V", pin2: "net.GND" }} />
    <Resistor0603 name="R_FAN_FB_TOP" schX={4.5} schY={-1.7} schRotation={270} resistance="110k" manufacturerPartNumber="0603WAF1103T5E"
      supplierPartNumbers={{ jlcpcb: ["C25805"] }} pcbX={-33} pcbY={3.3000000000000043} schSheetName="FAN"
      connections={{ pin1: "net.FAN_12V", pin2: "net.FAN_FB" }} />
    <Resistor0603 name="R_FAN_FB_BOTTOM" schX={4.5} schY={-3.4} schRotation={270} resistance="10k" manufacturerPartNumber="0603WAF1002T5E"
      supplierPartNumbers={{ jlcpcb: ["C25804"] }} pcbX={-30} pcbY={3.3000000000000043} schSheetName="FAN"
      connections={{ pin1: "net.FAN_FB", pin2: "net.GND" }} />
    {/* Molex 47053-1000 is a standard keyed PC fan header. Compatible 12 V
        3-pin fans use pins 1-3; 4-pin fans run at full speed with PWM unconnected.
        The open-collector tach output is pulled up to the MCU supply.
        https://noctua.at/pub/media/wysiwyg/Noctua_PWM_specifications_white_paper.pdf */}
    <A_1812L050_30PR name="F_FAN" pcbX={-17.3} pcbY={-30.2} pcbRotation={180} layer="bottom"
      schX={8.6} schY={2} schSheetName="FAN"
      connections={{ pin1: "net.FAN_12V", pin2: "net.FAN_12V_OUT" }} />
    <PcFanHeader name="J_FAN" {...connectorPlacements.J_FAN} schX={11.5} schY={1.2} schRotation={0} schSheetName="FAN"
      connections={{ pin1: "net.GND", pin2: "net.FAN_12V_OUT", pin3: "net.FAN_TACH_RAW" }} noConnect={["pin4"]} />
    <PESD15VL1BA name="D_FAN_TACH_ESD" pcbX={-24.5} pcbY={-25.9}
      schX={11.5} schY={-3.8} schSheetName="FAN"
      connections={{ pin1: "net.FAN_TACH_RAW", pin2: "net.GND" }} />
    <BAT54W name="D_FAN_TACH_ISOLATE" pcbX={14.7} pcbY={-31.8}
      schX={14.3} schY={6.5} schRotation={90} schSheetName="FAN"
      connections={{ pin1: "net.FAN_TACH_BIAS", pin2: "net.CTRL_3V3" }} />
    <Resistor0603 name="R_FAN_TACH_PULLUP" resistance="4.7k" pcbX={21.1} pcbY={-22.1}
      schX={14.3} schY={4.2} schRotation={270} schSheetName="FAN"
      manufacturerPartNumber="0603WAF4701T5E" supplierPartNumbers={{ jlcpcb: ["C23162"] }}
      connections={{ pin1: "net.FAN_TACH_BIAS", pin2: "net.FAN_TACH_RAW" }} />
    <Resistor0603 name="R_FAN_TACH_SERIES" resistance="10k" pcbX={24} pcbY={-21.5} pcbRotation={180}
      schX={16} schY={-0.6} schSheetName="FAN"
      manufacturerPartNumber="0603WAF1002T5E" supplierPartNumbers={{ jlcpcb: ["C25804"] }}
      connections={{ pin1: "net.FAN_TACH_RAW", pin2: "net.FAN_TACH_FILTERED" }} />
    <CL10B103KB8NNNC name="C_FAN_TACH_FILTER" maxVoltageRating="50V"
      manufacturerPartNumber="CL10B103KB8NNNC" supplierPartNumbers={{ jlcpcb: ["C1589"] }}
      pcbX={19.7} pcbY={-30.25} schX={16.4} schY={-2.7} schRotation={270} schSheetName="FAN"
      connections={{ pin1: "net.FAN_TACH_FILTERED", pin2: "net.GND" }} />
    {/* 1.1–1.6 kHz RC. The open collector inverts the pulse without
        changing its cadence. The series resistor limits base current under a 12 V tach fault. */}
    <BZT52C12S name="D_FAN_TACH_GATE" pcbX={22.5} pcbY={-30.3} pcbRotation={90}
      schX={18.5} schY={-4} schRotation={90} schSheetName="FAN"
      connections={{ pin1: "net.FAN_TACH_FILTERED", pin2: "net.GND" }} />
    <MMBT3904_RANGE_100_300_ name="Q_FAN_TACH" pcbX={19} pcbY={-26.25} schX={19.8} schY={-0.6} schSheetName="FAN" />
    <trace from=".Q_FAN_TACH > .pin1" to="net.FAN_TACH_FILTERED" />
    <trace from=".Q_FAN_TACH > .pin2" to="net.GND" />
    <trace from=".Q_FAN_TACH > .pin3" to="net.FAN_TACH" />
    <Resistor0603 name="R_FAN_TACH_DRAIN" resistance="22k" pcbX={15.4} pcbY={-28.7}
      schX={20} schY={2.7} schRotation={270} schSheetName="FAN"
      manufacturerPartNumber="0603WAF2202T5E" supplierPartNumbers={{ jlcpcb: ["C31850"] }}
      connections={{ pin1: "net.CTRL_3V3", pin2: "net.FAN_TACH" }} />

    <FanRouting />
  </>
}
