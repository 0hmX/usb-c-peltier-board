import type { Circuit } from "tscircuit"
import { Union } from "./union"

// Follow the connected traces and the conductors declared inside components.
export function sourceNetUnion(circuit: InstanceType<typeof Circuit>) {
  const union = new Union()
  for (const trace of circuit.db.source_trace.list())
    union.join([...trace.connected_source_port_ids, ...trace.connected_source_net_ids])
  for (const part of circuit.db.source_component.list())
    for (const ports of part.internally_connected_source_port_ids ?? []) union.join(ports)
  return union
}
