import { generalPd } from "./general-pd-fixture"
import { sourcePin } from "./source-pin"

export function pinNet(name: string, pin: number) {
  const { circuit, union } = generalPd
  const port = sourcePin(name, pin)
  const nets = circuit.db.source_net.list().filter(net =>
    union.root(net.source_net_id) === union.root(port.source_port_id))
  if (nets.length > 1) throw new Error(`Conflicting nets on ${name}.${pin}: ${nets.map(net => net.name)}`)
  return nets[0]?.name
}
