import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"

export function sourceIdSignature(items: AnyCircuitElement[]) {
  const db = cju(items)
  const nets = new Map(db.source_net.list().map(net => [net.source_net_id, net.name]))
  const source = new Set<AnyCircuitElement>([...db.source_trace.list(), ...db.source_port.list()])
  return JSON.stringify(items.filter(item => source.has(item)).map(item =>
    item.type === "source_trace" ? { ...item, connected_source_net_ids: item.connected_source_net_ids.map(id => nets.get(id)) } : item))
}
