import { Arc, Point, Polygon, Segment, Vector } from "@flatten-js/core";
import { EPS, type Point2 } from "./types";
import { disk } from "./disk"

export function stroke({ a, b, r1, r2 = r1 }: { a: Point2; b: Point2; r1: number; r2?: number }) {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (![a.x, a.y, b.x, b.y, r1, r2].every(Number.isFinite) || Math.min(r1, r2) <= 0)
    throw new Error("Invalid trace coordinate or width")
  if (length <= Math.abs(r1 - r2) + EPS) return r1 >= r2 ? disk(a, r1) : disk(b, r2)
  const angle = Math.acos((r1 - r2) / length)
  const lowerA = new Point(r1 * Math.cos(-angle), r1 * Math.sin(-angle))
  const lowerB = new Point(length + r2 * Math.cos(-angle), r2 * Math.sin(-angle))
  const upperA = new Point(r1 * Math.cos(angle), r1 * Math.sin(angle))
  const upperB = new Point(length + r2 * Math.cos(angle), r2 * Math.sin(angle))
  return new Polygon([
    new Segment(lowerA, lowerB), new Arc(new Point(length, 0), r2, -angle, angle, true),
    new Segment(upperB, upperA), new Arc(new Point(0, 0), r1, angle, 2 * Math.PI - angle, true),
  ]).rotate(Math.atan2(b.y - a.y, b.x - a.x)).translate(new Vector(a.x, a.y))
}
