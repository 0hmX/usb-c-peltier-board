import { segmentSegment } from "./segment-segment"
import { inside } from "./inside"
import type { Opening, Stroke } from "./types"

/** Edge-to-edge distance from an inked stroke to a mask opening; negative overlaps are reported as 0. */
export function strokeToOpening(s: Stroke, o: Opening) {
  if (o.kind === "disk") return Math.max(0, segmentSegment(s, o) - o.r - s.r)
  if (inside(s.a, o.points) || inside(s.b, o.points)) return 0
  const edge = o.points.reduce((min, p, i) =>
    Math.min(min, segmentSegment(s, { a: p, b: o.points[(i + 1) % o.points.length]! })), Infinity)
  return Math.max(0, edge - o.r - s.r)
}
