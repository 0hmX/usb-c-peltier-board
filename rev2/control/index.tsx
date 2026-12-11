import { Microcontroller } from "./microcontroller"
import { LogicPower } from "./logic-power"
import { CableLink } from "./cable-link"
import { Interlock, Qwiic } from "./external-io"

export default function ControlModule() {
  return <board name="REV2_CONTROL" width="44mm" height="42mm" thickness="1.6mm"
    layers={4} routingDisabled>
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
    <hole name="H1" diameter="3.2mm" pcbX={-16.5} pcbY={15.5} />
    <hole name="H2" diameter="3.2mm" pcbX={11} pcbY={16.2} />
    <hole name="H3" diameter="3.2mm" pcbX={11} pcbY={-16.2} />
  </board>
}
