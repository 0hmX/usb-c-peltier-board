import type { AnyCircuitElement } from "circuit-json"
import { cju } from "@tscircuit/circuit-json-util"
import Flatbush from "flatbush"
import { disk } from "./physical-copper/disk"
import { capsule } from "./physical-copper/capsule"
import { padShape } from "./physical-copper/pad-shape"
import { touches } from "./physical-copper/touches"
import { EPS, type Element } from "./physical-copper/types"

/** Drill webs are a fabrication constraint even when the copper shares a net. */
export function drillSmtClearanceViolations(json: AnyCircuitElement[], thermalPairs = new Set<string>()) {
  const db = cju(json), minimum = 0.15
  const components = new Map(db.pcb_component.list().map(e => [e.pcb_component_id, e]))
  const pads = db.pcb_smtpad.list().map(e => ({ id: e.pcb_smtpad_id, shape: padShape(e, components) }))
  const violations: { drill: string; pad: string; actual: number; minimum: number }[] = []
  if (!pads.length) return violations
  const index = new Flatbush(pads.length)
  for (const { shape } of pads) { const b = shape.box; index.add(b.xmin, b.ymin, b.xmax, b.ymax) }
  index.finish()
  const drills = new Set<AnyCircuitElement>([...db.pcb_via.list(), ...db.pcb_plated_hole.list()])
  for (const element of json) {
    if (!drills.has(element)) continue
    const e: Element = element
    const id = e[`${e.type}_id`]
    const drill = e.hole_diameter ? disk({ x: e.x, y: e.y }, e.hole_diameter / 2)
      : capsule({ x: e.x, y: e.y, width: e.hole_width, height: e.hole_height, degrees: e.ccw_rotation ?? 0 })
    const b = drill.box
    for (const i of index.search(b.xmin - minimum, b.ymin - minimum, b.xmax + minimum, b.ymax + minimum)) {
      const pad = pads[i]!
      if (e.type === "pcb_via" && thermalPairs.has(`via_in_pad_${id}_${pad.id}`)) continue
      const actual = touches(drill, pad.shape) ? 0 : drill.distanceTo(pad.shape)[0]
      if (actual < minimum - EPS) violations.push({ drill: id, pad: pad.id, actual, minimum })
    }
  }
  return violations
}
