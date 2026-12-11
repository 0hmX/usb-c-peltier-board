import { Fragment } from "react"
import { QwiicHeader, Ads1219Footprint, LeadedFootprint } from "./footprints"
import { Cap, EsdArray, Res } from "./parts"

const adcPinLabels = {
  pin1: "RESET_N", pin2: "DGND", pin3: "AGND", pin4: "AIN3", pin5: "AIN2",
  pin6: "REFN", pin7: "REFP", pin8: "AIN1", pin9: "AIN0", pin10: "AVDD",
  pin11: "DVDD", pin12: "DRDY_N", pin13: "SDA", pin14: "SCL", pin15: "A0",
  pin16: "A1", pin17: "EP",
} as const

export function Acquisitions() {
  return <>
    {[1, 2].map(index => {
      const oddPort = 2 * index - 1
      const evenPort = 2 * index
      const schX = index === 1 ? -7 : 7
      const pcbX = index === 1 ? -7 : 7
      const section = `ADC${index}`
      const position = { schSheetName: "ADC", schSectionName: section }
      return <Fragment key={index}>
        <chip name={`U${index}`} {...position} schX={schX} schY={2} schWidth={2.05} pcbX={pcbX} pcbY={0}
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
        <Res name={`R${index}01`} part="link" {...position} schX={schX - 3} schY={-4}
          pcbX={index === 1 ? -11 : 11} pcbY={1} a={`A0_${index}`} b={index === 1 ? "GND" : "V3V3"} />
        <Res name={`R${index}02`} part="pull" {...position} schX={schX + 2} schY={-4}
          pcbX={index === 1 ? -11 : 11} pcbY={-1} a="V3V3" b={`DRDY${index}_N`} />
        <Cap name={`C${index}01`} part="bypass" {...position} schX={index === 1 ? -3.2 : -1.4} schY={-6.8}
          pcbX={index === 1 ? -5.75 : 5.75} pcbY={-3.25} a="EXC" />
        <Cap name={`C${index}02`} part="bypass" {...position} schX={index === 1 ? 1.4 : 3.2} schY={-6.8}
          pcbX={index === 1 ? -8.2 : 8.2} pcbY={0} layer="bottom" a="V3V3" />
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

    <QwiicHeader name="J5" {...bus} schX={-12} schY={7} pcbX={-18.65} pcbY={7.5} pcbRotation={270}
      schPinArrangement={{ rightSide: [1, 2, 3, 4] }} />
    <QwiicHeader name="J6" {...bus} schX={-3} schY={7} pcbX={18.65} pcbY={7.5} pcbRotation={90}
      schPinArrangement={{ leftSide: [1, 2, 3, 4] }} />
    <Res name="R5" {...bus} part="i2c" doNotPlace schX={-8.4} schY={3.5} pcbX={-14} pcbY={4.5}
      a="V3V3" b="SDA" />
    <Res name="R6" {...bus} part="i2c" doNotPlace schX={-5.6} schY={3.5} pcbX={-20.75} pcbY={-3} pcbRotation={90}
      a="V3V3" b="SCL" />
    <EsdArray name="D5" {...bus} schX={-12} schY={3.2} pcbX={-18.65} pcbY={7.5} layer="bottom"
      signals={["SDA", "SCL", "V3V3", "GND"]} />


    <chip name="FB1" {...power} schX={8.8} schY={4.9} pcbX={0} pcbY={10}
      footprint="0603" manufacturerPartNumber="GZ1608D601TF"
      schWidth={0.7} schHeight={0.45} schPinArrangement={{ leftSide: [1], rightSide: [2] }}
      supplierPartNumbers={{ jlcpcb: ["C1002"] }}
      connections={{ pin1: "net.V3V3", pin2: "net.EXC" }} />
    <Cap name="C5" {...power} part="bulk" schX={4} schY={4.6} pcbX={0} pcbY={8.2} a="V3V3" />
    <Cap name="C6" {...power} part="analog" schX={10} schY={4.6} pcbX={0} pcbY={12} a="EXC" />

    <chip name="U3" {...diagnose} schX={-5.5} schY={-4} schWidth={2.05} pcbX={0} pcbY={3.4}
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
    <Res name="R7" {...diagnose} part="pull" schX={-11} schY={-6.5} pcbX={-5} pcbY={6.3} layer="bottom" pcbRotation={180} a="V3V3" b="RESET_N" />
    <Res name="R8" {...diagnose} part="pull" schX={-11} schY={-8.6} pcbX={-5} pcbY={4.5} a="V3V3" b="INT_N" />
    <Res name="R9" {...diagnose} part="pull" schX={-5.5} schY={-8.6} pcbX={0} pcbY={-10} a="DIAG_SEL" b="GND" />
    <Res name="R10" {...diagnose} part="pull" schX={0} schY={-8.6} pcbX={5} pcbY={4.5} a="P3_UNUSED" b="GND" />
    <Cap name="C7" {...power} part="bypass" schX={5.8} schY={4.6} pcbX={0} pcbY={6} a="V3V3" />

    <chip name="U4" {...diagnose} schX={7} schY={-3.3} pcbX={0} pcbY={-2.1}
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
    <Cap name="C8" {...power} part="bypass" schX={7.6} schY={4.6} pcbX={0} pcbY={-6.5} a="V3V3" />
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
