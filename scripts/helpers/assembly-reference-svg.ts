import type { AnyCircuitElement } from "circuit-json"
import { convertCircuitJsonToAssemblySvg } from "circuit-to-svg"

export function assemblyReferenceSvg(circuit: AnyCircuitElement[], side: "top" | "bottom") {
  const sourceIds = new Set(circuit.flatMap(element =>
    element.type === "source_component" ? [element.source_component_id] : []))
  const componentIds = new Set(circuit.flatMap(element =>
    element.type === "pcb_component" && element.layer === side &&
    sourceIds.has(element.source_component_id) ? [element.pcb_component_id] : []))
  const elements = circuit.filter(element => {
    switch (element.type) {
      case "pcb_component":
        return componentIds.has(element.pcb_component_id)
      case "pcb_port":
        return element.pcb_component_id !== undefined && componentIds.has(element.pcb_component_id)
      case "pcb_smtpad":
        return element.layer === side
      case "source_component":
      case "pcb_board":
      case "pcb_hole":
      case "pcb_plated_hole":
        return true
      default:
        return false
    }
  })
  return convertCircuitJsonToAssemblySvg(elements, { width: 1800, height: 1730, includeVersion: false })
}
