import type { AnyCircuitElement, SourcePort } from "circuit-json";
import type { SourcePortId } from "./source-connectivity"

type SourceComponentId = string
type SourceComponent = Extract<AnyCircuitElement, { type: "source_component" }>

export function sourcePortName(
  id: SourcePortId,
  { ports, components }: { ports: Map<SourcePortId, SourcePort>; components: Map<SourceComponentId, SourceComponent> },
) {
  const port = ports.get(id)!
  return `${components.get(port.source_component_id!)!.name}.pin${port.pin_number ?? port.name}`
}
