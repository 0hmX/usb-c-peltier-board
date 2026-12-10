import type { CopperNetContext, Element } from "./types"
import { namedNet } from "./named-net"

export function declaredNet(element: Element | undefined, ctx: CopperNetContext): string | undefined {
  const { elementsById, sourceToKey, expectedNets, pcbPorts } = ctx
  if (!element) return
  if (element.source_net_id) return namedNet(element.source_net_id, ctx)
  if (element.source_trace_id) {
    const trace = elementsById.get(element.source_trace_id)
    const key = trace?.connected_source_port_ids.map((id: string) => sourceToKey.get(id)).find((key: string) => expectedNets.has(key))
    return key ? expectedNets.get(key)?.join(",") : trace?.connected_source_net_ids.map((id: string) => namedNet(id, ctx)).find(Boolean)
  }
  if (element.type === "pcb_via" && element.pcb_trace_id) return declaredNet(elementsById.get(element.pcb_trace_id), ctx)
  const port = sourceToKey.get(pcbPorts.get(element.pcb_port_id ?? "")?.source_port_id ?? "")
  return port ? expectedNets.get(port)?.join(",") || `NC:${port}` : undefined
}
