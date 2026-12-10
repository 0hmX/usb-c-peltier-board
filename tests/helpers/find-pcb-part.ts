import type { Circuit } from "tscircuit"
import { findSourcePart } from "./find-source-part"

export function findPcbPart(circuit: InstanceType<typeof Circuit>, name: string) {
  const source = findSourcePart(circuit, name)
  return circuit.db.pcb_component.list().find(part => part.source_component_id === source?.source_component_id)
}
