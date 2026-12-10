import { Fragment } from "react"
import { connectorPlacements } from "../assembly/connector-placement"
import { B3B_PH_K_S_LF__SN_ as HotProbeHeader } from "../../imports/B3B_PH_K_S_LF__SN_"
import { B04B_XASK_1_LF__SN_ as ColdProbeHeader } from "../../imports/B04B_XASK_1_LF__SN_"
import { PESD3V3S2UT_215 as ProbeClamp } from "../../imports/PESD3V3S2UT_215"
import { ERJ_UP3F1000V as ProbeSupplyResistor } from "../../imports/ERJ_UP3F1000V"
import { CC0603KRX7R9BB104 as Capacitor100nF } from "../parts/C14663"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"

// One externally powered DS18B20 per port. XA position 4 carries no probe wire.
export function TemperaturePorts() {
  return <>
    <HotProbeHeader name="J_HOT_SENSOR" {...connectorPlacements.J_HOT_SENSOR}
      schX={10} schY={4} schSheetName="SENSORS"
      connections={{ pin1: "net.HOT_PROBE_3V3", pin2: "net.HOT_SENSOR_DATA", pin3: "net.GND" }} />
    <ColdProbeHeader name="J_COLD_SENSOR" {...connectorPlacements.J_COLD_SENSOR}
      schX={10} schY={-5} schSheetName="SENSORS" noConnect={["pin4"]}
      connections={{ pin1: "net.COLD_PROBE_3V3", pin2: "net.COLD_SENSOR_DATA", pin3: "net.GND" }} />
    {([
      { side: "HOT", schY: 4, pullY: 10, seriesY: 6, pullX: 20.65, capX: 19, capY: 3, limitX: 21.3, limitY: 7.85, clampX: 24.56, clampY: 10.35 },
      { side: "COLD", schY: -5, pullY: -5.3, seriesY: -10.7, pullX: 22.4, capX: 22.4, capY: -2, limitX: 19.0, limitY: -5.0, clampX: 23.0, clampY: -8.08 },
    ] as const).map(({ side, schY, pullX, pullY, seriesY, capX, capY, limitX, limitY, clampX, clampY }) => {
      const supply = `net.${side}_PROBE_3V3`, data = `net.${side}_SENSOR_DATA`
      return <Fragment key={side}>
        <Resistor0603 schSheetName="SENSORS" name={`R_${side}_PULLUP`} resistance="4.7k" pcbX={pullX} pcbY={pullY}
          schX={-1} schY={schY + 0.7} schRotation={270}
          manufacturerPartNumber="0603WAF4701T5E" supplierPartNumbers={{ jlcpcb: ["C23162"] }}
          connections={{ pin1: "net.CTRL_3V3", pin2: data }} />
        <Resistor0603 schSheetName="SENSORS" name={`R_${side}_SERIES`} resistance="100" pcbX={22.4} pcbY={seriesY}
          schX={-7} schY={schY} manufacturerPartNumber="0603WAF1000T5E" supplierPartNumbers={{ jlcpcb: ["C22775"] }}
          connections={{ pin1: `net.${side}_DATA_MCU`, pin2: data }} />
        <ProbeSupplyResistor schSheetName="SENSORS" name={`R_${side}_LIMIT`} pcbX={limitX} pcbY={limitY}
          schX={-7} schY={schY + 3.2}
          connections={{ pin1: "net.CTRL_3V3", pin2: supply }} />
        <Capacitor100nF schSheetName="SENSORS" name={`C_${side}_SENSOR`} maxVoltageRating="50V" pcbX={capX} pcbY={capY}
          schX={4} schY={schY + 2} schRotation={270}
          connections={{ pin1: supply, pin2: "net.GND" }} />
        <ProbeClamp schSheetName="SENSORS" name={`U_${side}_ESD`} pcbX={clampX} pcbY={clampY}
          schX={4} schY={schY - 2}
          connections={{ pin1: supply, pin2: data, pin3: "net.GND" }} />
      </Fragment>
    })}
  </>
}
