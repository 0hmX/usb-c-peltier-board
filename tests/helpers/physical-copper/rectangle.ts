import { Box, Polygon, Vector } from "@flatten-js/core";
import type { Point2 } from "./types"

export function rectangle({ x, y, width: w, height: h, degrees = 0 }: Point2 & { width: number; height: number; degrees?: number }) {
  return new Polygon(new Box(-w / 2, -h / 2, w / 2, h / 2)).rotate(degrees * Math.PI / 180).translate(new Vector(x, y))
}
