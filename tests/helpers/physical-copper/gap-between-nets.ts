import type { CopperGraph } from "./types";
import { copperForNet } from "./copper-for-net";
import { touches } from "./touches"

/** Smallest same-layer copper gap between two nets, or Infinity when they never share a layer. */
export function gapBetweenNets({ a, b, layer }: { a: string; b: string; layer?: string }, graph: CopperGraph) {
  const others = copperForNet(b, graph).filter(node => !layer || node.layer === layer)
  return copperForNet(a, graph).filter(node => !layer || node.layer === layer).reduce((gap, x) => others.reduce((inner, y) =>
    y.layer !== x.layer ? inner : touches(x.shape, y.shape) ? 0 : Math.min(inner, x.shape.distanceTo(y.shape)[0]), gap), Infinity)
}
