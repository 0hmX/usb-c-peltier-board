import { USB4085_GF_A } from "../../imports/USB4085_GF_A"
import { USBLC6_2SC6 } from "../../imports/USBLC6_2SC6"
import { TPS2116DRLR } from "../../imports/TPS2116DRLR"
import { TLV75533PDBVR } from "../../imports/TLV75533PDBVR"
import { AO3400A } from "../../imports/AO3400A"
import { ProgrammingInputProtection } from "../../src/board/programming-input-protection"
import { TPD2E2U06DCKR } from "./parts/TPD2E2U06DCKR"
import { TS3USB221ARSER } from "./parts/TS3USB221ARSER"
import { C, R } from "./passives"

const usb = "USB_PROGRAM"
const power = "LOGIC_POWER"

export function LogicPower() {
  return <>
    <group name="PROGRAM_PROTECTION_PLACEMENT" pcbX={38} pcbY={17}>
      <ProgrammingInputProtection compactSchematic />
    </group>
    <schematicsheet name={usb} displayName="USB PROGRAM · receptacle and data" sheetIndex={0} />
    <schematicsection name="RECEPTACLE" displayName="USB-C device" />
    <schematicsection name="DATA" displayName="VBUS-controlled USB data connection" />
    <USB4085_GF_A name="J_PROGRAM" pcbX={14.7} pcbY={0} pcbRotation={90}
      schX={-11.5} schY={2} schSheetName={usb} schSectionName="RECEPTACLE"
      schWidth={1.57} schHeight={4.4}
      schPinArrangement={{ leftSide: [2, 8, 9, 16, 17], rightSide: [3, 7, 10, 15, 1, 14, 4, 13, 5, 12, 6, 11] }}
      connections={{
        pin1: "net.PROGRAM_CC1", pin14: "net.PROGRAM_CC2",
        pin2: "net.GND", pin8: "net.GND", pin9: "net.GND", pin16: "net.GND", pin17: "net.GND",
        pin3: "net.PROGRAM_VBUS_RAW", pin7: "net.PROGRAM_VBUS_RAW",
        pin10: "net.PROGRAM_VBUS_RAW", pin15: "net.PROGRAM_VBUS_RAW",
        pin4: "net.PROGRAM_USB_DP", pin13: "net.PROGRAM_USB_DP",
        pin5: "net.PROGRAM_USB_DM", pin12: "net.PROGRAM_USB_DM",
      }} noConnect={["SBU1", "SBU2"]} />
    <R name="R_CC1" value="5.1k" from="PROGRAM_CC1" to="GND" schSheetName={usb}
      sch={[-11, -5]} pcb={[10.05, 4.35]} vertical />
    <R name="R_CC2" value="5.1k" from="PROGRAM_CC2" to="GND" schSheetName={usb}
      sch={[-7, -5]} pcb={[18.2, 16.35]} vertical />
    <TPD2E2U06DCKR name="D_PROGRAM_CC" schSheetName={usb} schX={-3.25} schY={-5}
      pcbX={11.65} pcbY={6.95} schPinArrangement={{ leftSide: [1, 2], bottomSide: [3], rightSide: [] }}
      connections={{ pin1: "net.PROGRAM_CC1", pin2: "net.PROGRAM_CC2", pin3: "net.GND" }} />
    <USBLC6_2SC6 name="U_PROGRAM_ESD" schX={-3.25} schY={3.6} schSheetName={usb} pcbX={9.75} pcbY={0.3}
      schPinArrangement={{ leftSide: [3, 1], rightSide: [4, 6], topSide: [5], bottomSide: [2] }}
      connections={{ pin1: "net.PROGRAM_USB_DM", pin6: "net.PROGRAM_USB_DM", pin3: "net.PROGRAM_USB_DP",
        pin4: "net.PROGRAM_USB_DP", pin2: "net.GND", pin5: "net.LOGIC_5V" }} />
    <C name="C_PROGRAM_ESD" value="100nF" net="LOGIC_5V" schSheetName={usb} sch={[-3.25, 7]} pcb={[14.5, -5.55]} />
    <TS3USB221ARSER name="U_USB_DATA" schX={5.3} schY={3.6} schSheetName={usb} schSectionName="DATA"
      pcbX={6.45} pcbY={0} schWidth={2.15}
      schPinArrangement={{ leftSide: [8, 7, 6], rightSide: [1, 2, 3, 4], topSide: [10], bottomSide: [9, 5] }}
      connections={{
        pin1: "net.USB_SW_DP", pin2: "net.USB_SW_DM", pin5: "net.GND",
        pin6: "net.PROGRAM_PRESENT_N", pin7: "net.PROGRAM_USB_DM", pin8: "net.PROGRAM_USB_DP",
        pin9: "net.GND", pin10: "net.CTRL_3V3",
      }} noConnect={["pin3", "pin4"]} />
    <C name="C_USB_SWITCH" value="100nF" net="CTRL_3V3" schSheetName={usb} sch={[9, 7]} pcb={[7.15, 1.8]} />
    <R name="R_USB_DP" value="27" from="USB_SW_DP" to="RP_USB_DP" schSheetName={usb} sch={[11.1, 4.2]} pcb={[4.6, 6.65]} />
    <R name="R_USB_DM" value="27" from="USB_SW_DM" to="RP_USB_DM" schSheetName={usb} sch={[11.1, 2.8]} pcb={[4, -7.05]} />
    <AO3400A name="Q_PROGRAM_PRESENT" schSheetName={usb} schX={6} schY={-5}
      pcbX={13.8} pcbY={-9.05}
      connections={{ pin1: "net.PROGRAM_VBUS", pin2: "net.GND", pin3: "net.PROGRAM_PRESENT_N" }} />
    <R name="R_PROGRAM_PRESENT" value="10k" from="CTRL_3V3" to="PROGRAM_PRESENT_N" schSheetName={usb}
      sch={[10, -4]} pcb={[7.7, -9.75]} vertical />
    <R name="R_PROGRAM_DISCHARGE" value="10k" from="PROGRAM_VBUS" to="GND" schSheetName={usb}
      sch={[2, -5]} pcb={[10.05, -4.5]} vertical />

    <group schSheetName={usb}>
      <netlabel net="GND" connection=".D_PROGRAM_CC > .pin3" schX={-3.25} schY={-6.1} anchorSide="top" />
      <netlabel net="GND" connection=".Q_PROGRAM_PRESENT > .pin2" schX={6.5} schY={-6.5} anchorSide="top" />
    </group>

    <schematicsheet name={power} displayName="PROGRAM-priority 5 V mux and 3.3 V supply" sheetIndex={1} />
    <schematicsection name="MUX" displayName="Reverse-blocking source selection" />
    <schematicsection name="LDO" displayName="3.3 V logic and Qwiic" />
    <TPS2116DRLR name="U_LOGIC_MUX" schX={-3} schY={3} schSheetName={power} schSectionName="MUX"
      pcbX={5.5} pcbY={10} schWidth={2.055}
      schPinArrangement={{ leftSide: [3, 6, 5, 4], rightSide: [2, 7, 8], bottomSide: [1] }}
      connections={{ pin1: "net.GND", pin2: "net.LOGIC_5V", pin3: "net.PROGRAM_VBUS",
        pin4: "net.USB_PRIORITY", pin5: "net.PROGRAM_VBUS", pin6: "net.AUX_5V", pin7: "net.LOGIC_5V" }}
      noConnect={["ST"]} />
    <R name="R_PRIORITY_TOP" value="30k" from="PROGRAM_VBUS" to="USB_PRIORITY" schSheetName={power}
      sch={[-8, -1]} pcb={[2.4, 12.45]} vertical />
    <R name="R_PRIORITY_BOTTOM" value="10k" from="USB_PRIORITY" to="GND" schSheetName={power}
      sch={[-8, -3.4]} pcb={[8.45, 10.2]} vertical />
    <C name="C_PROGRAM_IN" value="1uF" net="PROGRAM_VBUS" schSheetName={power} sch={[-12, 5]} pcb={[-4, 4.7]} />
    <C name="C_AUX_IN" value="1uF" net="AUX_5V" schSheetName={power} sch={[-12, 1]} pcb={[-1, 13.9]} />
    <C name="C_LOGIC_5V" value="2.2uF" net="LOGIC_5V" schSheetName={power} sch={[3, 1]} pcb={[8.25, 7.7]} />
    <TLV75533PDBVR name="U_3V3" schX={8} schY={3} schSheetName={power} schSectionName="LDO"
      pcbX={12.7} pcbY={10.6} schWidth={1.45}
      schPinArrangement={{ leftSide: [1, 3], rightSide: [5, 4], bottomSide: [2] }}
      connections={{ pin1: "net.LOGIC_5V", pin2: "net.GND", pin3: "net.LOGIC_5V", pin5: "net.CTRL_3V3" }}
      noConnect={["NC"]} />
    <C name="C_3V3_OUT" value="2.2uF" net="CTRL_3V3" schSheetName={power} sch={[12, 1]} pcb={[17, 14.45]} />
    <group schSheetName={power}>
      <schematictext text="VIN1 has a 4.0 V nominal priority threshold. Both inputs have reverse blocking."
        schX={0} schY={-6} fontSize={0.32} />
    </group>
  </>
}
