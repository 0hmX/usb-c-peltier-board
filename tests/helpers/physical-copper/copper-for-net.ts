import type { CopperGraph } from "./types"

export function copperForNet(name: string, { expected, portNodes, union, nodes, segmentLengths }: CopperGraph) {
  const group = expected.groups.find(group => group.nets.includes(name))
  const roots = new Set(group?.ports.flatMap(port => (portNodes.get(port) ?? []).map(id => union.root(id))))
  return nodes.filter((_, i) => roots.has(union.root(String(i))))
    .map(node => ({ ...node, lengthMm: segmentLengths.get(node.id) ?? 0 }))
}
