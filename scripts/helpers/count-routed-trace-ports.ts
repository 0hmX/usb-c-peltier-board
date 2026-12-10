import type { SourceTrace } from "circuit-json"
import type { SourcePortId } from "../../tests/helpers/source-connectivity"

export const countRoutedTracePorts = (trace: SourceTrace, routedPorts: Set<SourcePortId>) =>
  trace.connected_source_port_ids.filter(id => routedPorts.has(id)).length
