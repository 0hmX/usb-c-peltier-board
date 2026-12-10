import { EPS, type CopperGraph, type CopperId, type CopperNetContext, type LayerIndex } from "./types";
import { copperNet } from "./copper-net"

export function hasForeignCopperWithin(
  { id, gap }: { id: CopperId; gap: number },
  { nodes, union, layerIndices, netContext }: Pick<CopperGraph, "nodes" | "union"> & { layerIndices: LayerIndex[]; netContext: CopperNetContext },
) {
  const nodeId = nodes.findIndex(node => node.id === id)
  if (nodeId < 0) throw new Error(`Unknown copper element: ${id}`)
  const a = nodes[nodeId]!, root = union.root(String(nodeId)), box = a.shape.box
  const layer = layerIndices.find(layer => layer.ids.includes(nodeId))!
  const net = copperNet({ node: a, root }, netContext)
  return layer.index.search(box.xmin - gap, box.ymin - gap, box.xmax + gap, box.ymax + gap)
    .some(i => {
      const otherId = layer.ids[i]!, b = nodes[otherId]!, otherRoot = union.root(String(otherId))
      return root !== otherRoot && (!net || net !== copperNet({ node: b, root: otherRoot }, netContext)) &&
        a.shape.distanceTo(b.shape)[0] < gap - EPS
    })
}
