import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import { Union } from "./union"
import { append } from "./physical-copper/append"

export type PinKey = string
export type SourcePortId = string
type SourceRootId = string

export function sourceConnectivity(json: AnyCircuitElement[]) {
  const db = cju(json)
  const components = new Map(db.source_component.list().map(e => [e.source_component_id, e]))
  const union = new Union(), internal: string[][] = []
  for (const e of json) {
    if (e.type === "source_trace") union.join([...e.connected_source_port_ids, ...e.connected_source_net_ids])
    if (e.type === "source_component") internal.push(...e.internally_connected_source_port_ids ?? [])
    if (e.type === "source_component_internal_connection") internal.push(e.source_port_ids)
  }
  for (const ids of internal) union.join(ids)
  const ports = new Map<PinKey, SourcePortId>(), sourceToKey = new Map<SourcePortId, PinKey>()
  for (const port of db.source_port.list().filter(port => components.has(port.source_component_id ?? ""))) {
    const key = `${components.get(port.source_component_id!)!.name}.${port.pin_number ?? port.name}`
    if (ports.has(key)) throw new Error(`Duplicate physical pin identity: ${key}`)
    ports.set(key, port.source_port_id)
    sourceToKey.set(port.source_port_id, key)
  }
  const names = new Map<SourceRootId, string[]>(), peers = new Map<SourceRootId, PinKey[]>()
  for (const e of db.source_net.list()) append(names, { key: union.root(e.source_net_id), entry: e.name })
  for (const [key, id] of ports) append(peers, { key: union.root(id), entry: key })
  const groups = [...peers].map(([id, keys]) => ({ nets: [...names.get(id) ?? []].sort(), ports: keys.sort() }))
    .sort((a, b) => a.ports.join() < b.ports.join() ? -1 : a.ports.join() > b.ports.join() ? 1 : 0)
  const internalKeys = internal.map(ids => ids.map(id => sourceToKey.get(id)).filter((id): id is string => !!id))
  return { ports, groups, internalKeys, signature: JSON.stringify(groups) }
}
export type ExpectedConnectivity = ReturnType<typeof sourceConnectivity>
