import type { AnyCircuitElement } from "circuit-json"

export const physicalCopperVia = (x: number): AnyCircuitElement => ({ type: "pcb_via", pcb_via_id: `arbitrary-via-${x}`, x, y: 0,
  outer_diameter: 0.5, hole_diameter: 0.2, layers: ["top", "bottom"] })
