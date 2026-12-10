import { Vector } from "@flatten-js/core";
import type { Point2 } from "./types";
import { stroke } from "./stroke"

export function capsule({ x, y, width: w, height: h, degrees = 0 }: Point2 & { width: number; height: number; degrees?: number }) {
  const half = Math.abs(w - h) / 2, radius = Math.min(w, h) / 2
  return stroke({ a: { x: w > h ? -half : 0, y: w > h ? 0 : -half },
    b: { x: w > h ? half : 0, y: w > h ? 0 : half }, r1: radius })
    .rotate(degrees * Math.PI / 180).translate(new Vector(x, y))
}
