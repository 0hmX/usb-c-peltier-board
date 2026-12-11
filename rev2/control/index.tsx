import { Fragment } from "react"
import { Microcontroller } from "./microcontroller"
import { LogicPower } from "./logic-power"
import { CableLink } from "./cable-link"
import { Interlock, Qwiic } from "./external-io"
import { RoutedCopper, type RoutedCopperProps } from "../../src/board/routed-copper"
import routingData from "./routing-data.json"

const legends = [
  ["PROGRAM", 18.25, 5.26],
  ["EXPANSION", 17.85, 19.7],
  ["SENSOR STRIP", 17.4, -19.1],
  ["STOP", -16.8, -19.1],
  ["THERMOSTAT", -8.1, -20.28],
  ["POWER LINK", -18, 12.4],
] as const
// A 32-sided pour cutout needs a 3.77 mm vertex radius to clear 3.75 mm at the flats.
const mountKeepoutRadius = 3.77
const mounts = [[-16.5, 15.5], [16.9, -4.5], [11, -16.2]] as const

export default function ControlModule({ copper = routingData as RoutedCopperProps }: { copper?: RoutedCopperProps } = {}) {
  return <board name="REV2_CONTROL" width="44mm" height="42mm" thickness="1.6mm"
    layers={4} defaultViaTenting="both_sides" routeRemaining={false} isViaInPadAllowed
    minTraceWidth={0.2} minTraceToPadEdgeClearance={0.17} minPadEdgeToPadEdgeClearance={0.17}
    minViaEdgeToPadEdgeClearance={0.17} minViaHoleDiameter={0.3} minViaPadDiameter={0.6}
    minTraceToHoleEdgeClearance={0.25} minViaHoleEdgeToViaHoleEdgeClearance={0.25}
    minBoardEdgeClearance={1} pcbStyle={{ viaHoleDiameter: 0.3, viaPadDiameter: 0.6 }}
    pcbSx={{
      "& silkscreentext": { visibility: "hidden" },
      "& group[name=OPERATOR_LEGENDS] silkscreentext": { visibility: "visible" },
    }}>
    <net name="GND" isGroundNet />
    <net name="AUX_5V" isPowerNet />
    <net name="PROGRAM_VBUS_RAW" isPowerNet />
    <net name="PROGRAM_VBUS" isPowerNet />
    <net name="LOGIC_5V" isPowerNet />
    <net name="CTRL_3V3" isPowerNet />
    <net name="RP_CORE_1V1" isPowerNet />
    <RoutedCopper {...copper} />
    <Microcontroller />
    <LogicPower />
    <CableLink />
    <Interlock />
    <Qwiic />
    {mounts.map(([pcbX, pcbY], index) =>
      <Fragment key={index}>
        <hole name={`H${index + 1}`} diameter={3.2} pcbX={pcbX} pcbY={pcbY} />
        <keepout shape="circle" radius={mountKeepoutRadius} layers={["top", "inner1", "inner2", "bottom"]} pcbX={pcbX} pcbY={pcbY} />
      </Fragment>)}
    <group name="OPERATOR_LEGENDS">
      {legends.map(([label, pcbX, pcbY]) =>
        <Fragment key={label}>
          <silkscreentext text={label} pcbX={pcbX} pcbY={pcbY} fontSize={0.8} />
        </Fragment>)}
    </group>
    <copperpour name="USB_L3_GROUND" layer="inner2" connectsTo="net.GND"
      outline={[{ x: 12.35, y: 3.9 }, { x: 16.65, y: 3.9 }, { x: 16.65, y: 6.95 }, { x: 12.35, y: 6.95 }]}
      clearance={0.2} boardEdgeMargin={0} useThermalReliefs={false} unbroken />
    <copperpour name="L2_GROUND" layer="inner1" connectsTo="net.GND"
      clearance={0.2} boardEdgeMargin={1} useThermalReliefs={false} unbroken />
  </board>
}
