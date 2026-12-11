import { Channel } from "./channel"
import { Input } from "./input"
import { Link } from "./link"
import { Supplies } from "./supplies"

export default function Rev2Power() {
  return <board name="REV2_POWER" width={78} height={70} layers={4} thickness={1.6}
    routingDisabled pcbPack pcbPackGap={0.2}>
    <net name="GND" isGroundNet />
    <Input />
    <Supplies />
    <Link />
    <Channel number={1} />
    <Channel number={2} />
  </board>
}
