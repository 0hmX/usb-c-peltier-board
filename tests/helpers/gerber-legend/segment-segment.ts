import type { P } from "./types";
import { subtract } from "./subtract";
import { cross } from "./cross";
import { pointSegment } from "./point-segment"

export function segmentSegment({ a, b }: { a: P; b: P }, { a: c, b: d }: { a: P; b: P }) {
  const d1 = cross(subtract(b, a), subtract(c, a)), d2 = cross(subtract(b, a), subtract(d, a))
  const d3 = cross(subtract(d, c), subtract(a, c)), d4 = cross(subtract(d, c), subtract(b, c))
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0
  return Math.min(pointSegment(a, { a: c, b: d }), pointSegment(b, { a: c, b: d }), pointSegment(c, { a, b }), pointSegment(d, { a, b }))
}
