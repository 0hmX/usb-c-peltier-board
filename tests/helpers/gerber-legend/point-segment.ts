import type { P } from "./types";
import { subtract } from "./subtract"

export function pointSegment(p: P, { a, b }: { a: P; b: P }) {
  const d = subtract(b, a), l = d.x * d.x + d.y * d.y
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / l)) : 0
  return Math.hypot(p.x - a.x - t * d.x, p.y - a.y - t * d.y)
}
