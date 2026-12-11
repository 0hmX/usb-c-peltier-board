import { Fragment } from "react"
import { QwiicHeader, Ads1219Footprint, LeadedFootprint } from "./footprints"
import { Cap, EsdArray, Res } from "./parts"

const adcPinLabels = {
  pin1: "RESET_N", pin2: "DGND", pin3: "AGND", pin4: "AIN3", pin5: "AIN2",
  pin6: "REFN", pin7: "REFP", pin8: "AIN1", pin9: "AIN0", pin10: "AVDD",
  pin11: "DVDD", pin12: "DRDY_N", pin13: "SDA", pin14: "SCL", pin15: "A0",
  pin16: "A1", pin17: "EP",
} as const

const filterEscapes = [
  [
    { x: 1.67, y: -0.75 }, { x: 2.02, y: -1.1 },
    { x: 2.02, y: -1.4, via: true, fromLayer: "top", toLayer: "bottom" },
    { x: 2.02, y: -2.045 }, { x: 2.1, y: -2.125 },
  ],
  [
    { x: 0.75, y: -2.05 }, { x: 0.95, y: -2.25 },
    { x: 0.95, y: -2.32, via: true, fromLayer: "top", toLayer: "bottom" },
    { x: 0.95, y: -1.81 }, { x: 0.55, y: -1.41 },
  ],
  [
    { x: -0.75, y: -2.215 },
    { x: -0.86, y: -2.325, via: true, fromLayer: "top", toLayer: "bottom" },
    { x: -0.86, y: -1.415 }, { x: -0.95, y: -1.325 },
  ],
  [
    { x: -2.1, y: -0.75 }, { x: -2.35, y: -1 },
    { x: -2.35, y: -1.85, via: true, fromLayer: "top", toLayer: "bottom" },
    { x: -2.35, y: -1.85 }, { x: -2.35, y: -1.15 }, { x: -2.5, y: -1 },
  ],
] as const

export function Acquisitions() {
  return <>
    {[1, 2].map(index => {
      const oddPort = 2 * index - 1
      const evenPort = 2 * index
      const schX = index === 1 ? -7 : 7
      const pcbX = index === 1 ? -13 : 4.25
      const section = `ADC${index}`
      const position = { schSheetName: "ADC", schSectionName: section }
      return <Fragment key={index}>
        <chip name={`U${index}`} {...position} schX={schX} schY={2} schWidth={2.05} pcbX={pcbX} pcbY={2.75}
          footprint={<Ads1219Footprint />} manufacturerPartNumber="ADS1219IRTER"
          supplierPartNumbers={{ jlcpcb: ["C2670319"] }} pinLabels={adcPinLabels}
          pinAttributes={{
            pin1: { isInput: true, mustBeConnected: true }, pin2: { requiresGround: true },
            pin3: { requiresGround: true }, pin4: { isInput: true, mustBeConnected: true },
            pin5: { isInput: true, mustBeConnected: true }, pin6: { isInput: true, mustBeConnected: true },
            pin7: { isInput: true, mustBeConnected: true }, pin8: { isInput: true, mustBeConnected: true },
            pin9: { isInput: true, mustBeConnected: true }, pin10: { requiresPower: true },
            pin11: { requiresPower: true }, pin12: { isOutput: true }, pin13: { isInput: true, isOutput: true },
            pin14: { isInput: true }, pin15: { isInput: true, mustBeConnected: true },
            pin16: { isInput: true, mustBeConnected: true }, pin17: { requiresGround: true },
          }}
          schPinArrangement={{ leftSide: [9, 8, 5, 4, 7, 6], rightSide: [13, 14, 12, 1, 16, 15],
            topSide: [10, 11], bottomSide: [2, 3, 17] }}
          connections={{
            RESET_N: "net.RESET_N", DGND: "net.GND", AGND: "net.GND",
            AIN3: `net.P${evenPort}_N`, AIN2: `net.P${evenPort}_P`,
            REFN: "net.GND", REFP: "net.EXC",
            AIN1: `net.P${oddPort}_N`, AIN0: `net.P${oddPort}_P`,
            AVDD: "net.EXC", DVDD: "net.V3V3", DRDY_N: `net.DRDY${index}_N`,
            SDA: "net.SDA", SCL: "net.SCL", A0: `net.A0_${index}`, A1: "net.V3V3", EP: "net.GND",
          }} />
        {[oddPort, evenPort].flatMap(port => [1, 2].map(pin => `C${port}${pin}`))
          .map((cap, input) => <Fragment key={cap}><trace from={`U${index}.AIN${input}`} to={`${cap}.pin1`}
            pcbPath={[...filterEscapes[input]!]} maxLength={4.5} /></Fragment>)}
        {/* Sense both sides of the local analog bypass independently of the load feeds. */}
        <trace from={`U${index}.REFP`} to={`C${index}01.pin1`} maxLength={6} pcbPath={[
          { x: 0.25, y: -2.55 }, { x: 0.8, y: -3.1 },
          { x: 2.425, y: -3.1 }, { x: 2.925, y: -2.6 },
        ]} />
        <trace from={`U${index}.REFN`} to={`C${index}01.pin2`} maxLength={9} pcbPath={[
          { x: -0.25, y: -2.8 }, { x: 0.65, y: -3.7 },
          { x: 3.875, y: -3.7 }, { x: 4.575, y: -3 },
        ]} />
        <trace from={`U${index}.AVDD`} to={`C${index}01.pin1`} pcbPath={[
          { x: 2.075, y: -0.25 }, { x: 2.925, y: -1.1 },
        ]} maxLength={2} />
        <trace from={`U${index}.EP`} to={`U${index}.AGND`} pcbPath={[
          { x: -0.25, y: -0.25 },
        ]} />
        {index === 1 && <trace from="U1.A0" to="R101.pin1" pcbPath={[
          { x: -0.25, y: 2.95 }, { x: 0.125, y: 3.325 },
        ]} />}
        <Res name={`R${index}01`} part="link" {...position} schX={schX - 3} schY={-4}
          pcbX={pcbX + 0.95} pcbY={6.5} pcbRotation={index === 1 ? 0 : 180} layer={index === 1 ? "top" : "bottom"} a={`A0_${index}`} b={index === 1 ? "GND" : "V3V3"} />
        <trace from={`U${index}.DRDY_N`} to={`R${index}02.pin2`} pcbPath={[
          { x: 1.9, y: 0.75 }, { x: 2.925, y: 1.775 },
        ]} />
        <Res name={`R${index}02`} part="pull" {...position} schX={schX + 2} schY={-4}
          pcbX={pcbX + 3.85} pcbY={4.85} pcbRotation={180} a="V3V3" b={`DRDY${index}_N`} />
        <Cap name={`C${index}01`} part="bypass" {...position} schX={index === 1 ? -3.2 : -1.4} schY={-6.8}
          pcbX={pcbX + 3.75} pcbY={1.65} a="EXC" maxDecouplingTraceLength={2} />
        <Cap name={`C${index}02`} part="bypass" {...position} schX={index === 1 ? 1.4 : 3.2} schY={-6.8}
          pcbX={pcbX + 3.75} pcbY={3.25} a="V3V3" />
      </Fragment>
    })}
    <group schSheetName="ADC">
      <schematictext schX={0} schY={8} fontSize={0.4}
        text="Both converters use the filtered excitation rail as external reference" />
    </group>
  </>
}

const muxLabels = {
  pin1: "SEL", pin2: "S1A", pin3: "S1B", pin4: "D1", pin5: "S2A", pin6: "S2B", pin7: "D2",
  pin8: "GND", pin9: "D3", pin10: "S3B", pin11: "S3A", pin12: "D4",
  pin13: "S4B", pin14: "S4A", pin15: "EN_N", pin16: "VDD",
} as const

export function QwiicInterface() {
  const bus = { schSheetName: "QWIIC", schSectionName: "BUS" }
  const power = { schSheetName: "QWIIC", schSectionName: "EXCITATION" }
  const diagnose = { schSheetName: "QWIIC", schSectionName: "DIAGNOSTICS" }
  return <>

    <QwiicHeader name="J5" {...bus} schX={-12} schY={7} pcbX={18.2} pcbY={7.9} pcbRotation={90}
      schPinArrangement={{ rightSide: [1, 2, 3, 4] }} />
    <QwiicHeader name="J6" {...bus} schX={-3} schY={7} pcbX={18.2} pcbY={-0.35} pcbRotation={90}
      schPinArrangement={{ leftSide: [1, 2, 3, 4] }} />
    <Res name="R5" {...bus} part="i2c" doNotPlace schX={-8.4} schY={3.5} pcbX={14.95} pcbY={3.75}
      a="V3V3" b="SDA" />
    <Res name="R6" {...bus} part="i2c" doNotPlace schX={-5.6} schY={3.5} pcbX={18.15} pcbY={3.75}
      a="V3V3" b="SCL" />
    <EsdArray name="D5" {...bus} schX={-12} schY={3.2} pcbX={14.65} pcbY={7.9} pcbRotation={270} layer="bottom"
      signals={["SDA", "SCL", "V3V3", "GND"]} />


    <EsdArray name="D6" {...bus} schX={-3} schY={3.2} pcbX={16.25} pcbY={-0.35} pcbRotation={270} layer="bottom"
      signals={["SDA", "SCL", "V3V3", "GND"]} />

    <chip name="FB1" {...power} schX={8.84} schY={4.9} pcbX={-1.65} pcbY={10.5} pcbRotation={180}
      footprint="0603" manufacturerPartNumber="GZ1608D601TF"
      schWidth={0.7} schHeight={0.45} schPinArrangement={{ leftSide: [1], rightSide: [2] }}
      supplierPartNumbers={{ jlcpcb: ["C1002"] }}
      connections={{ pin1: "net.V3V3", pin2: "net.EXC" }} />
    <Cap name="C5" {...power} part="bulk" schX={4} schY={4.6} pcbX={1.5} pcbY={10.5} pcbRotation={180} a="V3V3" />
    <trace from="FB1.pin2" to="C6.pin1" pcbPath={[]} />
    <Cap name="C6" {...power} part="analog" schX={10.72} schY={4.6} pcbX={-4.75} pcbY={10.5} pcbRotation={180} a="EXC" />

    <chip name="U3" {...diagnose} schX={-5.5} schY={-4} schWidth={2.05} pcbX={1.65} pcbY={7.7} pcbRotation={180}
      footprint={<LeadedFootprint part="TCA9537" />} manufacturerPartNumber="TCA9537DGSR"
      supplierPartNumbers={{ jlcpcb: ["C3194597"] }}
      pinLabels={{ pin1: "P0", pin2: "P1", pin3: "P2", pin4: "P3", pin5: "GND",
        pin6: "RESET_N", pin7: "INT_N", pin8: "SCL", pin9: "SDA", pin10: "VCC" }}
      pinAttributes={{ pin5: { requiresGround: true }, pin10: { requiresPower: true },
        pin6: { isInput: true, mustBeConnected: true }, pin7: { isOutput: true },
        pin8: { isInput: true }, pin9: { isInput: true, isOutput: true } }}
      schPinArrangement={{ leftSide: [9, 8, 6, 7], rightSide: [1, 2, 3, 4], topSide: [10], bottomSide: [5] }}
      connections={{ P0: "net.DIAG_SEL", P1: "net.DRDY1_N", P2: "net.DRDY2_N", P3: "net.P3_UNUSED",
        GND: "net.GND", RESET_N: "net.RESET_N", INT_N: "net.INT_N", SCL: "net.SCL", SDA: "net.SDA", VCC: "net.V3V3" }} />
    <Res name="R7" {...diagnose} part="pull" schX={-11} schY={-6.5} pcbX={-4.2} pcbY={7.15} pcbRotation={180} a="V3V3" b="RESET_N" />
    <Res name="R8" {...diagnose} part="pull" schX={-11} schY={-8.6} pcbX={-4.2} pcbY={8.7} a="V3V3" b="INT_N" />
    <Res name="R9" {...diagnose} part="pull" schX={-5.5} schY={-8.6} pcbX={6.55} pcbY={7.1} a="DIAG_SEL" b="GND" />
    <Res name="R10" {...diagnose} part="pull" schX={0} schY={-8.6} pcbX={6.55} pcbY={8.65} a="P3_UNUSED" b="GND" />
    <Cap name="C7" {...power} part="bypass" schX={5.8} schY={4.6} pcbX={-1.2} pcbY={5.08} pcbRotation={180} a="V3V3" />

    <chip name="U4" {...diagnose} schX={7} schY={-3.3} pcbX={-4.45} pcbY={4.4} layer="bottom"
      footprint={<LeadedFootprint part="TMUX1574" />} manufacturerPartNumber="TMUX1574PWR"
      supplierPartNumbers={{ jlcpcb: ["C2673443"] }} pinLabels={muxLabels}
      pinAttributes={{ pin8: { requiresGround: true }, pin16: { requiresPower: true },
        pin1: { isInput: true, mustBeConnected: true }, pin15: { isInput: true, mustBeConnected: true } }}
      schPinArrangement={{ leftSide: [2, 3, 5, 6, 11, 10, 14, 13],
        rightSide: [4, 7, 9, 12, 1, 15], topSide: [16], bottomSide: [8] }}
      connections={{
        S1A: "net.P1_S", S1B: "net.P1_R", D1: "net.P1_N",
        S2A: "net.P2_S", S2B: "net.P2_R", D2: "net.P2_N",
        S3A: "net.P3_S", S3B: "net.P3_R", D3: "net.P3_N",
        S4A: "net.P4_S", S4B: "net.P4_R", D4: "net.P4_N",
        SEL: "net.DIAG_SEL", EN_N: "net.GND", GND: "net.GND", VDD: "net.V3V3",
      }} />
    <Cap name="C8" {...power} part="bypass" schX={6.84} schY={4.6} pcbX={-6.75} pcbY={9} pcbRotation={270} layer="bottom" a="V3V3" />
    <group schSheetName="QWIIC">
      <netlabel net="V3V3" connection=".U3 > .pin10" schX={-5.5} schY={-2.6} anchorSide="bottom" />
      <netlabel net="GND" connection=".U3 > .pin5" schX={-5.5} schY={-5.45} anchorSide="top" />
      <netlabel net="V3V3" connection=".U4 > .pin16" schX={7} schY={-1.3} anchorSide="bottom" />
      <netlabel net="GND" connectsTo={[".U4 > .pin8", ".U4 > .pin15"]} schX={7} schY={-5.5} anchorSide="top" />
      <schematictext schX={-13} schY={9} fontSize={0.28} anchor="left"
        text="J5 IN · J6 OUT · R5/R6 DNP with Control pull-ups" />
      <schematictext schX={7} schY={8.6} fontSize={0.28} text="FB1 · 600 Ω at 100 MHz" />
      <schematictext schX={7} schY={-8.4} fontSize={0.3}
        text="U3 · 0x49 / P0 low: SENSE− / P0 high: FORCE−" />
    </group>
  </>
}
