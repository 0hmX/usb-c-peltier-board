import type { AnyCircuitElement } from "circuit-json"

export function physicalCopperFixture(): AnyCircuitElement[] {
  const json: Partial<AnyCircuitElement>[] = [{ type: "pcb_board", num_layers: 4 }, { type: "source_net", source_net_id: "n", name: "SIGNAL" }]
  for (const [i, x] of [0, 2, 4].entries()) {
    json.push(
      { type: "source_component", source_component_id: `c${i}`, name: `P${i}` },
      { type: "source_port", source_port_id: `s${i}`, source_component_id: `c${i}`, name: "pin1", pin_number: 1 },
      { type: "pcb_port", pcb_port_id: `p${i}`, source_port_id: `s${i}`, x, y: 0, layers: ["top"] },
      { type: "pcb_smtpad", pcb_smtpad_id: `pad${i}`, pcb_port_id: `p${i}`, shape: "rect", x, y: 0, width: 0.6, height: 0.6, layer: "top" })
    if (i < 2) json.push({ type: "source_trace", source_trace_id: `st${i}`, connected_source_port_ids: [`s${i}`], connected_source_net_ids: ["n"] })
  }
  return json as AnyCircuitElement[]
}
