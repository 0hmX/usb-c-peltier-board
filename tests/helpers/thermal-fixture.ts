import type { AnyCircuitElement } from "circuit-json"
import { THERMAL_ARRAYS } from "./thermal-vias"

export function thermalFixture(): AnyCircuitElement[] {
  const json: any[] = [{ type: "source_net", source_net_id: "gnd", name: "GND" }]
  for (const array of THERMAL_ARRAYS) {
    const id = array.component
    json.push(
      { type: "source_component", source_component_id: id, name: id },
      { type: "source_port", source_port_id: id, source_component_id: id, pin_number: array.pin },
      { type: "source_trace", source_trace_id: id, connected_source_port_ids: [id], connected_source_net_ids: ["gnd"] },
      { type: "pcb_port", pcb_port_id: id, source_port_id: id },
      { type: "pcb_smtpad", pcb_smtpad_id: id, pcb_port_id: id, shape: "rect", width: 3.1, height: 3.1,
        x: (array.x[0] + array.x[array.x.length - 1]!) / 2, y: (array.y[0] + array.y[array.y.length - 1]!) / 2 })
    for (const x of array.x) for (const y of array.y) json.push({ type: "pcb_via", pcb_via_id: `${x},${y}`,
      x, y, source_net_id: "gnd", hole_diameter: 0.3, outer_diameter: 0.6, layers: ["top", "inner1", "inner2", "bottom"] })
  }
  return json
}
