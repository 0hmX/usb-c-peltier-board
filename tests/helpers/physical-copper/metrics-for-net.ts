import type { CopperGraph } from "./types"
import { copperForNet } from "./copper-for-net"

export function metricsForNet(name: string, graph: CopperGraph) {
  const copper = copperForNet(name, graph), ids = new Set(copper.map(node => node.id))
  return { traceLengthMm: copper.reduce((sum, node) => sum + node.lengthMm, 0),
    viaCount: [...ids].filter(id => graph.viaIds.has(id)).length }
}
