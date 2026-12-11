import { Fragment } from "react"
import { Microcontroller } from "./microcontroller"
import { LogicPower } from "./logic-power"
import { CableLink } from "./cable-link"
import { Interlock, Qwiic } from "./external-io"

const mounts = [[-16.5, 15.5], [16.9, -4.5], [11, -16.2]] as const

export default function ControlModule({ autoroute = false }: { autoroute?: boolean } = {}) {
  return <board name="REV2_CONTROL" width="44mm" height="42mm" thickness="1.6mm"
    layers={4} defaultViaTenting="both_sides" routingDisabled={!autoroute} routeRemaining={autoroute}
    minTraceWidth={0.2} minTraceToPadEdgeClearance={0.17} minPadEdgeToPadEdgeClearance={0.17}
    minViaEdgeToPadEdgeClearance={0.17} minViaHoleDiameter={0.3} minViaPadDiameter={0.6}
    minTraceToHoleEdgeClearance={0.25} minViaHoleEdgeToViaHoleEdgeClearance={0.25}
    minBoardEdgeClearance={1} pcbStyle={{ viaHoleDiameter: 0.3, viaPadDiameter: 0.6 }}>
    <net name="GND" isGroundNet />
    <net name="AUX_5V" isPowerNet />
    <net name="PROGRAM_VBUS_RAW" isPowerNet />
    <net name="PROGRAM_VBUS" isPowerNet />
    <net name="LOGIC_5V" isPowerNet />
    <net name="CTRL_3V3" isPowerNet />
    <net name="RP_CORE_1V1" isPowerNet />
    <Microcontroller />
    <LogicPower />
    <CableLink />
    <Interlock />
    <Qwiic />
    {mounts.map(([pcbX, pcbY], index) =>
      <Fragment key={index}>
        <hole name={`H${index + 1}`} diameter={3.2} pcbX={pcbX} pcbY={pcbY} />
        <keepout shape="circle" radius={3.75} layers={["top", "inner1", "inner2", "bottom"]} pcbX={pcbX} pcbY={pcbY} />
      </Fragment>)}
    <copperpour name="L2_GROUND" layer="inner1" connectsTo="net.GND"
      clearance={0.2} boardEdgeMargin={1} useThermalReliefs={false} unbroken />
  </board>
}
