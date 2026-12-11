import { Fragment } from "react"
import { B2B_XH_A_LF__SN_ as JST_XH_2 } from "../../imports/B2B_XH_A_LF__SN_"
import { AO3400A } from "../../imports/AO3400A"
import { BAT54WS } from "../../imports/BAT54WS"
import { SM04B_SRSS_TB_LF__SN_ } from "./parts/SM04B_SRSS_TB_LF__SN_"
import { TPD2E2U06DCKR } from "./parts/TPD2E2U06DCKR"
import { C, R } from "./passives"

const safety = "INTERLOCK"
const qwiic = "QWIIC"

export function Interlock() {
  return <>
    <schematicsheet name={safety} displayName="STOP and thermostat · dry contacts and proof test" sheetIndex={7} />
    <JST_XH_2 name="J_STOP" pcbX={-16.8} pcbY={-15.7} schX={-10} schY={4} schSheetName={safety}
      schWidth={1.1} connections={{ pin1: "net.LOOP_OUT", pin2: "net.LOOP_MID" }} />
    <JST_XH_2 name="J_THERMOSTAT" pcbX={-8.1} pcbY={-17.2} schX={-3.6} schY={4} schSheetName={safety}
      schWidth={1.1} connections={{ pin1: "net.LOOP_MID", pin2: "net.LOOP_BACK" }} />
    <solderjumper name="SJ_STOP" footprint="solderjumper2" pcbX={-10.2} pcbY={-12.05}
      schX={-10} schY={0.5} schSheetName={safety} doNotPlace
      connections={{ pin1: "net.LOOP_OUT", pin2: "net.LOOP_MID" }} />
    <solderjumper name="SJ_THERMOSTAT" footprint="solderjumper2" pcbX={-2.65} pcbY={-12.95}
      schX={-3.6} schY={0.5} schRotation={180} schSheetName={safety} doNotPlace
      connections={{ pin1: "net.LOOP_MID", pin2: "net.LOOP_BACK" }} />
    <TPD2E2U06DCKR name="D_LOOP_ESD" pcbX={-10.25} pcbY={-5.35}
      schX={-8} schY={-4.4} schSheetName={safety}
      schPinArrangement={{ leftSide: [1, 2], bottomSide: [3], rightSide: [] }}
      connections={{ pin1: "net.LOOP_OUT", pin2: "net.LOOP_BACK", pin3: "net.GND" }} />
    <TPD2E2U06DCKR name="D_LOOP_MID_ESD" pcbX={-10.2} pcbY={-8.9}
      schX={-2} schY={-4.4} schSheetName={safety}
      schPinArrangement={{ leftSide: [1, 2], bottomSide: [3], rightSide: [] }}
      connections={{ pin1: "net.LOOP_MID", pin3: "net.GND" }} noConnect={["pin2"]} />
    {/* With EN held low, sink the Power-limited send to interrupt receiver current.
        The Schottky blocks positive injection if the test FET shorts gate to drain. */}
    <BAT54WS name="D_LOOP_TEST" pcbX={-14.8} pcbY={-12.4} layer="bottom" schX={9} schY={3} schRotation={270} schSheetName={safety}
      connections={{ pin1: "net.LOOP_TEST_DRAIN", pin2: "net.LOOP_OUT" }} />
    <AO3400A name="Q_LOOP_TEST" pcbX={-18.6} pcbY={-12.3} layer="bottom" schX={9} schY={-0.2} schSheetName={safety}
      connections={{ pin1: "net.LOOP_TEST", pin2: "net.GND", pin3: "net.LOOP_TEST_DRAIN" }} />
    <R name="R_LOOP_TEST_OFF" value="100k" from="LOOP_TEST" to="GND"
      schSheetName={safety} sch={[5, -3.5]} pcb={[-2.35, -16.75]} vertical />
    <group schSheetName={safety}>
      <schematictext text="Fit two removable shorting plugs at assembly. Leave solder bypasses open."
        schX={-1} schY={7.5} fontSize={0.32} />

      <schematictext text="With both EN low, check OK before the test, open during the test and OK after release."
        schX={-1} schY={-8} fontSize={0.32} />
    </group>
  </>
}

export function Qwiic() {
  return <>
    <schematicsheet name={qwiic} displayName="Sensor and expansion Qwiic · I²C1" sheetIndex={8} />
    {([
      ["STRIP", -14.6, [[13.70, -10.55], [18.8, -10.3], [10.9, -9.18], [10.8, -11]]],
      ["EXPANSION", 15.45, [[13.6, 17.8], [20.03, 10.55], [10.55, 17.3], [10.65, 18.95]]],
    ] as const).map(([port, pcbY, [esd, bypass, ...series]], index) => {
      const schX = -7 + index * 13
      return <Fragment key={port}>
        <SM04B_SRSS_TB_LF__SN_ name={`J_${port}`} pcbX={18.05} pcbY={pcbY} pcbRotation={90}
          schSheetName={qwiic} schX={schX} schY={3.3} schWidth={1.7} schHeight={1.04}
          schPinArrangement={{ leftSide: [3, 4], rightSide: [], topSide: [2], bottomSide: [1, 5, 6] }}
          connections={{ pin1: "net.GND", pin2: "net.CTRL_3V3", pin3: `net.QWIIC_${port}_SDA`,
            pin4: `net.QWIIC_${port}_SCL`, pin5: "net.GND", pin6: "net.GND" }} />
        <TPD2E2U06DCKR name={`D_${port}_ESD`} pcbX={esd[0]} pcbY={esd[1]}
          schSheetName={qwiic} schX={schX} schY={-0.5}
          schPinArrangement={{ leftSide: [1, 2], bottomSide: [3], rightSide: [] }}
          connections={{ pin1: `net.QWIIC_${port}_SDA`, pin2: `net.QWIIC_${port}_SCL`, pin3: "net.GND" }} />
        <C name={`C_${port}`} value="100nF" net="CTRL_3V3" schSheetName={qwiic}
          sch={[-0.9 + index * 1.8, 6]} pcb={bypass} />
        {["SDA", "SCL"].map((line, lineIndex) =>
          <R key={line} name={`R_${port}_${line}`} value="22"
            from={`MCU_QWIIC_${line}`} to={`QWIIC_${port}_${line}`}
            schSheetName={qwiic} sch={[schX - 2, -3 - lineIndex * 1.3]} pcb={series[lineIndex]!} />)}
      </Fragment>
    })}
    {["SDA", "SCL"].map((line, index) =>
      <R key={line} name={`R_QWIIC_${line}_PU`} value="2.2k" from="CTRL_3V3" to={`MCU_QWIIC_${line}`}
        schSheetName={qwiic} sch={[-3 + index * 5, -6.6]} pcb={([[6.95, -4], [6.35, -2.35]] as const)[index]!} vertical />)}
    <group schSheetName={qwiic}>
      <netlabel net="CTRL_3V3" connection=".J_STRIP > .pin2" schX={-7} schY={4.85} anchorSide="bottom" />
      <netlabel net="CTRL_3V3" connection=".J_EXPANSION > .pin2" schX={6} schY={4.85} anchorSide="bottom" />
      <netlabel net="GND" connection=".D_EXPANSION_ESD > .pin3" schX={6} schY={-1.6} anchorSide="top" />
      <schematictext text="Start at 100 kHz with a 50 mA expansion budget."
        schX={0} schY={8.1} fontSize={0.32} />
    </group>
  </>
}
