import { type Polygon } from "@flatten-js/core";
import type { CopperGraph, CopperId } from "./types";
import type { PinKey } from "../source-connectivity";
import { append } from "./append"

export function addCopperNode(
  { shape, layer, id, type, port }: { shape: Polygon; layer: string; id: CopperId; type: string; port?: PinKey },
  { stack, nodes, union, portNodes }: Pick<CopperGraph, "nodes" | "union" | "portNodes"> & { stack: string[] },
) {
  if (!stack.includes(layer)) throw new Error(`Unknown copper layer: ${layer}`)
  const index = String(nodes.length)
  nodes.push({ shape, layer, id, type, port })
  union.root(index)
  if (port) append(portNodes, { key: port, entry: index })
  return index
}
