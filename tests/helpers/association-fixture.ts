import type { AnyCircuitElement } from "circuit-json"

export const associationFixture = (): AnyCircuitElement[] => [
  { type: "source_component", source_component_id: "c", name: "IC" },
  { type: "source_port", source_port_id: "s", source_component_id: "c", pin_number: 1 },
  { type: "source_net", source_net_id: "n", name: "N" },
  { type: "source_trace", source_trace_id: "t", connected_source_port_ids: ["s"], connected_source_net_ids: ["n"], max_length: 2 },
  { type: "pcb_port", pcb_port_id: "p", source_port_id: "s", x: 0, y: 0, layers: ["top"] },
  { type: "pcb_smtpad", pcb_smtpad_id: "pad", pcb_port_id: "p", shape: "rect", x: 0, y: 0, width: 0.6, height: 0.6, layer: "top" },
] as AnyCircuitElement[]
