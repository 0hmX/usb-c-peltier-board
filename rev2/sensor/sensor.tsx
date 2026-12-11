import { Fragment } from "react"
import { ProbePort } from "./probe-port"
import { Acquisitions, QwiicInterface } from "./acquisition"

export default function SensorStrip({ pt100Ports = [] }: {
  pt100Ports?: readonly (1 | 2 | 3 | 4)[]
}) {
  return <board width={44} height={26} layers={4} routingDisabled
    title="USB-C Peltier · Rev-2 Sensor Strip"
    schTraceAutoLabelEnabled schMaxTraceDistance={3}>
    <net name="GND" isGroundNet />
    <net name="V3V3" isPowerNet />
    <net name="EXC" isPowerNet />
    {[-16.5, 16.5].map(x => <Fragment key={x}>
      <hole pcbX={x} pcbY={0} diameter={3.2} />
      <keepout pcbX={x} pcbY={0} shape="circle" radius={3.75}
        layers={["top", "inner1", "inner2", "bottom"]} />
    </Fragment>)}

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
    <QwiicInterface />
    <Acquisitions />
    <ProbePort index={1} pt100={pt100Ports.includes(1)} sheet="CH1" schY={5} pcbX={-9} pcbY={9} />
    <ProbePort index={2} pt100={pt100Ports.includes(2)} sheet="CH1" schY={-4} pcbX={-9} pcbY={-9} />
    <ProbePort index={3} pt100={pt100Ports.includes(3)} sheet="CH2" schY={5} pcbX={9} pcbY={9} />
    <ProbePort index={4} pt100={pt100Ports.includes(4)} sheet="CH2" schY={-4} pcbX={9} pcbY={-9} />
  </board>
}
