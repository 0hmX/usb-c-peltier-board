import type { AnyCircuitElement, PcbPlatedHole, PcbSmtPad } from "circuit-json"
import { cju } from "@tscircuit/circuit-json-util"
import { padShape } from "./physical-copper/pad-shape"
import { point } from "./physical-copper/point"
import type { SourcePortId } from "./source-connectivity"
import { EPS } from "./physical-copper/types"

/** Endpoints inside real pad copper count even when displaced from pad center. */
export function copperPortContacts(json: AnyCircuitElement[]) {
  const db = cju(json)
  const components = new Map(db.pcb_component.list().map(e => [e.pcb_component_id, e]))
  const ports = new Map(db.pcb_port.list().map(e => [e.pcb_port_id, e]))
  const copperPads = new Set<AnyCircuitElement>([...db.pcb_smtpad.list(), ...db.pcb_plated_hole.list()])
  const pads = json.filter((e): e is PcbSmtPad | PcbPlatedHole => copperPads.has(e)).map(e => ({
    element: e, shape: padShape(e, components), port: ports.get(e.pcb_port_id ?? ""),
    layers: (e.type === "pcb_smtpad" ? [e.layer] : e.layers) as string[],
  })).filter(pad => pad.port?.source_port_id)
  return (endpoints: { x: number; y: number; layers: string[] }[]) => new Set<SourcePortId>(pads.filter(pad =>
    endpoints.some(endpoint => endpoint.layers.some(layer => pad.layers.includes(layer)) &&
      (pad.shape.contains(point(endpoint)) || pad.shape.distanceTo(point(endpoint))[0] <= EPS ||
        // Through-hole routes conventionally terminate at the drill center.
        (pad.element.type === "pcb_plated_hole" && Math.hypot(endpoint.x - pad.port!.x, endpoint.y - pad.port!.y) <= EPS))))
    .map(pad => pad.port!.source_port_id))
}
