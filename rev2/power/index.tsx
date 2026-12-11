import { Fragment } from "react"
import { Channel } from "./channel"
import { Input } from "./input"
import { Link } from "./link"
import { Supplies } from "./supplies"

export default function Rev2Power() {
  return <board name="REV2_POWER" width={78} height={70} layers={4} thickness={1.6}
    routingDisabled>
    <net name="GND" isGroundNet />
    {[-33, 33].flatMap(x => [-29, 29].map(y => (
      <Fragment key={`${x},${y}`}>
        <hole diameter={3.2} pcbX={x} pcbY={y} />
        <keepout shape="circle" radius={3.75} pcbX={x} pcbY={y} />
      </Fragment>
    )))}
    <silkscreentext text="TEC 1  A / B" pcbX={21} pcbY={32.3} fontSize={0.85} />
    <silkscreentext text="TEC 2  A / B" pcbX={21} pcbY={-32.3} fontSize={0.85} />
    <Input />
    <Supplies />
    <Link />
    <Channel number={1} />
    <Channel number={2} />
  </board>
}
