import { RoutedCopper, type RoutedCopperProps } from "../../src/board/routed-copper"
import routingData from "./routing-data.json"
import { Fragment } from "react"
import { ProbePort } from "./probe-port"
import { Acquisitions, QwiicInterface } from "./acquisition"

export default function SensorStrip({ pt100Ports = [] }: {
  pt100Ports?: readonly (1 | 2 | 3 | 4)[]
}) {
  return <board width={44} height={26} layers={4} thickness={1.6} defaultViaTenting="both_sides"
    minTraceWidth={0.18} minTraceToPadEdgeClearance={0.17} minPadEdgeToPadEdgeClearance={0.17}
    minViaEdgeToPadEdgeClearance={0.17} minViaHoleDiameter={0.25} minViaPadDiameter={0.5}
    minTraceToHoleEdgeClearance={0.25} minViaHoleEdgeToViaHoleEdgeClearance={0.25}
    minBoardEdgeClearance={1} pcbStyle={{ viaHoleDiameter: 0.25, viaPadDiameter: 0.5 }}
    title="USB-C Peltier · Rev-2 Sensor Strip" routeRemaining={false}
    pcbSx={{
      "& silkscreentext": { visibility: "hidden" },
      "& group[name=OPERATOR_LABELS] silkscreentext": { visibility: "visible" },
    }}
    schTraceAutoLabelEnabled schMaxTraceDistance={3}>
    <net name="GND" isGroundNet />
    <net name="V3V3" isPowerNet />
    <net name="EXC" isPowerNet />
    {[[-17.35, 8.35], [17, -8.1]].map(([x, y]) => <Fragment key={x}>
      <hole pcbX={x} pcbY={y} diameter={3.2} />
      <keepout pcbX={x} pcbY={y} shape="circle" radius={3.75}
        layers={["top", "inner1", "inner2", "bottom"]} />
    </Fragment>)}

    <group name="OPERATOR_LABELS">
      <silkscreentext text="SENSOR REV 2" pcbX={-10} pcbY={11.7} fontSize={1} />
      <silkscreentext text="QWIIC IN" pcbX={12.4} pcbY={10.1} fontSize={0.75} />
      <silkscreentext text="QWIIC OUT" pcbX={12.85} pcbY={2.2} fontSize={0.75} />
      {["1 HOT", "1 COLD", "2 HOT", "2 COLD"].map((label, index) =>
        <Fragment key={label}><silkscreentext text={label} pcbX={-16.75 + 8.75 * index} pcbY={-12.55} fontSize={0.65} /></Fragment>)}
    </group>

    <schematicsheet name="QWIIC" displayName="Qwiic, excitation and diagnostics" sheetIndex={1}>
      <schematicsection name="BUS" displayName="Qwiic daisy chain" />
      <schematicsection name="EXCITATION" displayName="Filtered excitation" />
      <schematicsection name="DIAGNOSTICS" displayName="Diagnostics" />
    </schematicsheet>
    <schematicsheet name="ADC" displayName="Two ADS1219 converters" sheetIndex={2}>
      <schematicsection name="ADC1" displayName="U1 · CH1 at 0x44" />
      <schematicsection name="ADC2" displayName="U2 · CH2 at 0x45" />
    </schematicsheet>
    <schematicsheet name="CH1" displayName="Channel 1 · Hot and Cold probes" sheetIndex={3}>
      <schematicsection name="PROBE_1" displayName="J1 · HOT probe" />
      <schematicsection name="PROBE_2" displayName="J2 · COLD probe" />
    </schematicsheet>
    <schematicsheet name="CH2" displayName="Channel 2 · Hot and Cold probes" sheetIndex={4}>
      <schematicsection name="PROBE_3" displayName="J3 · HOT probe" />
      <schematicsection name="PROBE_4" displayName="J4 · COLD probe" />
    </schematicsheet>
    <copperpour name="Quiet ground" layer="inner1" connectsTo="net.GND"
      unbroken boardEdgeMargin={1.025} clearance={0.25} />
    <QwiicInterface />
    <Acquisitions />
    <ProbePort index={1} pt100={pt100Ports.includes(1)} sheet="CH1" schY={5} pcbX={-16.75} pcbY={-6} />
    <ProbePort index={2} pt100={pt100Ports.includes(2)} sheet="CH1" schY={-4} pcbX={-8} pcbY={-6} />
    <ProbePort index={3} pt100={pt100Ports.includes(3)} sheet="CH2" schY={5} pcbX={0.75} pcbY={-6} />
    <ProbePort index={4} pt100={pt100Ports.includes(4)} sheet="CH2" schY={-4} pcbX={9.5} pcbY={-6} />
    <RoutedCopper {...routingData as RoutedCopperProps} />
  </board>
}
