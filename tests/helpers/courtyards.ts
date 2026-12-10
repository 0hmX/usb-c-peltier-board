import type { Circuit } from "tscircuit"
import { box } from "./box"
import { bounds } from "./bounds"

export function courtyards(board: InstanceType<typeof Circuit>) {
  return [
    ...board.db.pcb_courtyard_rect.list().map(rect => ({
      owner: rect.pcb_component_id,
      envelope: Math.round((rect.ccw_rotation ?? 0) / 90) % 2
        ? box(rect.center, { width: rect.height, height: rect.width }) : box(rect.center, rect),
    })),
    ...board.db.pcb_courtyard_outline.list().map(outline => ({
      owner: outline.pcb_component_id, envelope: bounds(outline.outline),
    })),
  ]
}

// Dimensions in the manufacturer drawing, ordered along and across the pin row,
// except USB where the drawing specifies width and shell length.
