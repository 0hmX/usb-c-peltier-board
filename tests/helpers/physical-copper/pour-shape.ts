import { Polygon } from "@flatten-js/core"
import type { PcbCopperPour } from "circuit-json"
import { rectangle } from "./rectangle"
import { cutHole } from "./cut-hole"
import { point } from "./point"

export function pourShape(e: PcbCopperPour) {
  if (e.shape === "rect") return rectangle({ ...e.center, width: e.width, height: e.height, degrees: e.rotation })
  if (e.shape === "polygon") return new Polygon(e.points.map(point))
  const shapeName: string = e.shape
  if (e.shape !== "brep") throw new Error(`Unsupported pour shape: ${shapeName}`)
  const shape = new Polygon(e.brep_shape.outer_ring.vertices.map(point))
  for (const ring of e.brep_shape.inner_rings ?? []) cutHole(shape, new Polygon(ring.vertices.map(point)))
  return shape
}
