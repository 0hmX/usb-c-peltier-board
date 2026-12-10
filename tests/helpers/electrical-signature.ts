import type { Circuit } from "tscircuit"
import { ownerName } from "./owner-name"
import { sourceNetUnion } from "./source-net-union"

export function electricalSignature(c: InstanceType<typeof Circuit>) {
  const union = sourceNetUnion(c)
  return c.db.source_port.list().map(port => JSON.stringify({
    name: ownerName(c, port.source_component_id), pin: port.pin_number,
    nets: c.db.source_net.list().filter(net => union.root(net.source_net_id) === union.root(port.source_port_id)).map(net => net.name).sort(),
  })).sort()
}
