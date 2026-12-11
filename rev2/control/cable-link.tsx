import { SMF6_0A } from "../../imports/SMF6_0A"
import { B20B_PADSS_1F_LF__SN_, linkPinNames } from "./parts/B20B_PADSS_1F_LF__SN_"
import { TPD2E2U06DCKR } from "./parts/TPD2E2U06DCKR"
import { R } from "./passives"

const link = "POWER_LINK"
const signals = "LINK_SIGNALS"


const outputs = [
  ["CH1_EN", -4.6, 4.75],
  ["CH1_DIR", -4.6, 3.1],
  ["CH1_PWM", -7.3, 1.3],
  ["CH2_EN", -7.3, -0.35],
  ["CH2_DIR", -7.3, -2],
  ["CH2_PWM", -7.3, -7.25],
  ["FAN_PWM", -4.75, -5.6],
  ["KEEPALIVE", -6.85, -12.05],
] as const
const inputs = [
  ["LINK_PRESENT_N", [-9.95, -9.4], [-11.15, 15.55]],
  ["CH1_FAULT_N", [-6.8, -10.45], [-11.15, 13.95]],
  ["CH2_FAULT_N", [-9.95, -11.05], [-7.4, 12.2]],
  ["FAN_TACH_N", [-13.7, -19.15], [-9.95, 8.05]],
  ["INTERLOCK_OK_N", [-1.55, -7], [-1.4, 2.85]],
] as const
const esdPairs = [
  ["PWR_SDA", "PWR_SCL", -10.15, 10.3], ["CH1_EN", "CH1_DIR", 2.9, 4.05], ["CH1_PWM", "CH1_FAULT_N", -10.15, 5.6],
  ["CH2_EN", "CH2_DIR", -10.15, 2.05], ["CH2_PWM", "CH2_FAULT_N", -10.15, -1.5], ["FAN_PWM", "FAN_TACH_N", -7.45, -1.6],
  ["KEEPALIVE", "INTERLOCK_OK_N", -7.45, 2.05], ["LINK_PRESENT_N", undefined, -7.6, -5.25],
] as const

export function CableLink() {
  return <>
    <schematicsheet name={link} displayName="Power cable · JST PAD connector and ESD" sheetIndex={5} />
    <B20B_PADSS_1F_LF__SN_ name="J_LINK" pcbX={-16.1} pcbY={0.9} pcbRotation={90}
      schX={-10.5} schY={1} schWidth={2.43} schHeight={4.2} schSheetName={link}
      schPinArrangement={{ leftSide: [], rightSide: Object.keys(linkPinNames) }}
      connections={{ ...Object.fromEntries(Object.entries(linkPinNames).map(([pin, label]) => [pin, `net.${label}`])),
        pin1: "net.GND", pin5: "net.GND" }} />
    {esdPairs.map(([first, second, pcbX, pcbY], index) =>
      <TPD2E2U06DCKR key={first} name={`D_LINK_${index + 1}`}
        schSheetName={link} schX={-1.5 + (index % 3) * 6.4} schY={6 - Math.floor(index / 3) * 4.5}
        pcbX={pcbX} pcbY={pcbY}
        schPinArrangement={{ leftSide: [1, 2], bottomSide: [3], rightSide: [] }}
        connections={{ pin1: `net.${first}`, ...(second ? { pin2: `net.${second}` } : {}), pin3: "net.GND" }}
        noConnect={second ? [] : ["pin2"]} />)}
    <SMF6_0A name="D_AUX_TVS" schSheetName={link} schX={11.3} schY={-3} schRotation={90}
      pcbX={-6.35} pcbY={13.35} connections={{ pin1: "net.AUX_5V", pin2: "net.GND" }} />
    <group schSheetName={link}>
      <netlabel net="GND" connection=".D_LINK_3 > .pin3" schX={11.3} schY={4.85} anchorSide="top" />
      <schematictext text="Pins 1 and 5 join the local ground plane. Loop clamps are on the STOP sheet."
        schX={0} schY={-7.8} fontSize={0.32} />
    </group>

    <schematicsheet name={signals} displayName="Power cable · signal conditioning" sheetIndex={6} />
    <schematicsection name="OUT" displayName="Control to Power · source termination" />
    <schematicsection name="IN" displayName="Power to Control · open-drain readback" />
    {outputs.map(([name, pcbX, pcbY], index) =>
      <R key={name} name={`R_${name}`} value="33" from={`MCU_${name}`} to={name}
        schSheetName={signals} schSectionName="OUT" layer="bottom" sch={[-8.5, 7 - index * 1.2]} pcb={[pcbX, pcbY]} />)}
    {["CH1_EN", "CH2_EN"].map((name, index) =>
      <R key={name} name={`R_${name}_OFF`} value="100k" from={`MCU_${name}`} to="GND"
        schSheetName={signals} layer="bottom" sch={[-11 + 5 * index, -5.3]} pcb={([[-10.3, -12.7], [-3.7, -12.6]] as const)[index]!} vertical />)}
    {inputs.map(([name, , pcb], index) =>
      <R key={name} name={`R_${name}_PU`} value="10k" from="CTRL_3V3" to={name}
        schSheetName={signals} schSectionName="IN" layer="bottom" sch={[6, 7.4 - index * 2.7]} pcb={pcb} vertical />)}
    {inputs.map(([name, pcb], index) =>
      <R key={name} name={`R_${name}`} value="33" from={name} to={`MCU_${name}`}
        schSheetName={signals} schSectionName="IN" layer="bottom" sch={[10, 6 - index * 2.7]} pcb={pcb} />)}
    {["PWR_SDA", "PWR_SCL"].map((name, index) =>
      <R key={name} name={`R_${name}`} value="22" from={`MCU_${name}`} to={name}
        schSheetName={signals} layer="bottom" sch={[-1.5, -6 - index * 1.35]} pcb={([[-2.4, 13.7], [0.7, 18.5]] as const)[index]!} />)}
    {["PWR_SDA", "PWR_SCL"].map((name, index) =>
      <R key={name} name={`R_${name}_PU`} value="2.2k" from="CTRL_3V3" to={name}
        schSheetName={signals} layer="bottom" sch={[4.5 + 5.6 * index, -7.2]} pcb={([[-1.5, 12], [3.85, 18.45]] as const)[index]!} vertical />)}
  </>
}
