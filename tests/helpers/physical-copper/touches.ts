import { type Polygon } from "@flatten-js/core"
import { EPS } from "./types"

export function touches(a: Polygon, b: Polygon) {
  return a.contains(b.vertices[0]!) || b.contains(a.vertices[0]!) || a.distanceTo(b)[0] <= EPS
}
