import { Polygon, Vector } from "@flatten-js/core"
import type { PcbComponent, PcbPlatedHole, PcbSmtPad, PcbVia } from "circuit-json"
import type { Element, PcbComponentId } from "./types"
import { disk } from "./disk"
import { cutHole } from "./cut-hole"
import { rectangle } from "./rectangle"
import { capsule } from "./capsule"
import { point } from "./point"

export function padShape(pad: PcbPlatedHole | PcbSmtPad | PcbVia, components: Map<PcbComponentId, PcbComponent>) {
  const e: Element = pad
  const { x, y } = e, degrees = e.ccw_rotation ?? 0
  if (e.type === "pcb_via") return cutHole(disk(e, e.outer_diameter / 2), disk(e, e.hole_diameter / 2))
  const plated = e.type === "pcb_plated_hole"
  const w = plated ? e.outer_width : e.width, h = plated ? e.outer_height : e.height
  let shape: Polygon
  if (e.shape === "circle") shape = disk(e, plated ? e.outer_diameter / 2 : e.radius)
  else if (["rect", "rotated_rect", "circle_with_rect_pad", "pill_hole_with_rect_pad", "rotated_pill_hole_with_rect_pad"].includes(e.shape)) shape = rectangle({ x, y, width: w, height: h, degrees })
  else if (["pill", "rotated_pill", "oval"].includes(e.shape)) shape = capsule({ x, y, width: w, height: h, degrees })
  else if (e.shape === "polygon") {
    shape = new Polygon(e.points.map(point))
    if (pad.type === "pcb_plated_hole") shape = shape.rotate((components.get(pad.pcb_component_id ?? "")?.rotation ?? 0) * Math.PI / 180).translate(new Vector(x, y))
  } else throw new Error(`Unsupported copper shape: ${e.type} ${e.shape}`)
  if (plated) cutHole(shape, e.hole_diameter ? disk(e, e.hole_diameter / 2) : capsule({ x, y, width: e.hole_width, height: e.hole_height, degrees }))
  return shape
}
