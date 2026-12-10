import type { AnyCircuitElement, LayerRef } from "circuit-json"

export const physicalCopperTrace = ({ layer = "top", x0 = 0, x1 = 2 }: { layer?: LayerRef; x0?: number; x1?: number } = {}): AnyCircuitElement => ({ type: "pcb_trace", pcb_trace_id: `trace${x0}`,
  source_trace_id: "st0", route: [x0, x1].map(x => ({ route_type: "wire", x, y: 0, width: 0.2, layer })) })
