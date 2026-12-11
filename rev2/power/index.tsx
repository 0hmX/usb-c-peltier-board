import { Fragment } from "react"
import { Channel } from "./channel"
import { RoutedCopper, type RoutedCopperProps } from "../../src/board/routed-copper"
import { Input } from "./input"
import { Link } from "./link"
import { Supplies } from "./supplies"
import routingData from "./routing-data.json"

export default function Rev2Power({ routingDisabled = false }: { routingDisabled?: boolean } = {}) {
  return <board name="REV2_POWER" width={94} height={84} layers={4} thickness={1.6}
    isViaInPadAllowed defaultViaTenting="both_sides" allowBlindAndBuriedVias={false}
    minTraceWidth={0.16} defaultTraceWidth={0.2} minTraceToPadEdgeClearance={0.17}
    minPadEdgeToPadEdgeClearance={0.17} minViaEdgeToPadEdgeClearance={0.17}
    minViaHoleDiameter={0.3} minViaPadDiameter={0.6} minTraceToHoleEdgeClearance={0.25}
    minViaHoleEdgeToViaHoleEdgeClearance={0.25} minBoardEdgeClearance={1}
    pcbStyle={{ viaHoleDiameter: 0.3, viaPadDiameter: 0.6 }}
    routeRemaining={false} routingDisabled={routingDisabled}>
    <net name="GND" isGroundNet />
    <copperpour connectsTo="net.GND" layer="inner1" boardEdgeMargin={1.05} clearance={0.20} unbroken />
    {[-41, 41].flatMap(x => [-36, 36].map(y => (
      <Fragment key={`${x},${y}`}>
        <hole diameter={3.2} pcbX={x} pcbY={y} />
        <keepout shape="circle" radius={3.75} layers={["top", "inner1", "inner2", "bottom"]} pcbX={x} pcbY={y} />
      </Fragment>
    )))}
    <silkscreentext text="TEC 1  A / B" pcbX={27} pcbY={40.5} fontSize={0.85} />
    <silkscreentext text="TEC 2  A / B" pcbX={27} pcbY={-40.5} fontSize={0.85} />
    <RoutedCopper {...routingData as RoutedCopperProps} />
    <group name="PD_INPUT" pcbX={0} pcbY={0}><Input /></group>
    <group name="REGULATORS_FAN" pcbX={0} pcbY={0}><Supplies /></group>
    <group name="CONTROL_LINK" pcbX={0} pcbY={0}><Link /></group>
    <Channel number={1} />
    <Channel number={2} />
  </board>
}
