import type { AnyCircuitElement } from "circuit-json"
import { cju } from "@tscircuit/circuit-json-util"
import type { RoutedCopperProps } from "../../src/board/routed-copper"
import { assertCopperAssociations } from "../../tests/helpers/copper-associations"
import { copperPortContacts, sourceConnectivity } from "../../tests/helpers/physical-copper"
import { sourcePortName } from "../../tests/helpers/source-port-name"
import { countRoutedTracePorts } from "./count-routed-trace-ports"
import { hasRoutingConstraint } from "./has-routing-constraint"

export function enrichCopper(circuit: AnyCircuitElement[], copper: RoutedCopperProps): RoutedCopperProps {
  const source = sourceConnectivity(circuit)
  const db = cju(circuit)
  const ports = new Map(db.source_port.list().map(port => [port.source_port_id, port]))
  const components = new Map(db.source_component.list().map(component => [component.source_component_id, component]))
  const portContext = { ports, components }
  const nets = db.source_net.list()
  const originalPorts = new Map([...source.ports].map(([key, id]) => [id, key]))
  const traces = db.source_trace.list().filter(item => item.connected_source_port_ids.length &&
    item.connected_source_port_ids.every(id => originalPorts.has(id)))
  const contacts = copperPortContacts(circuit)
  const routeEndpoints = copper.routes.map(({ route }) => contacts([route[0], route[route.length - 1]].filter(point => !!point)
    .map(point => ({ x: point.x, y: point.y, layers: point.route_type === "wire" ? [point.layer] : [point.from_layer, point.to_layer] }))))
  const routedPorts = new Set(routeEndpoints.flatMap(endpoints => [...endpoints]))
  const routes = copper.routes.map((route, index) => {
    const savedKey = route.sourceTraceKey ? JSON.parse(route.sourceTraceKey) : undefined
    if (!route.sourcePort && savedKey?.[0]?.length === 1 && (savedKey[2] != null || savedKey[3] != null))
      throw new Error(`Route ${index} (${route.net}) needs sourcePort to retain its saved single-pin constraint`)
    const endpoints = routeEndpoints[index]!
    if (route.sourcePort && ![...endpoints].some(id => sourcePortName(id, portContext) === route.sourcePort))
      throw new Error(`Route ${index} (${route.net}) sourcePort ${route.sourcePort} is not a physical endpoint`)
    const matches = traces.filter(trace => trace.connected_source_port_ids.every(id => source.groups.some(group =>
      group.nets.includes(route.net) && group.ports.includes(originalPorts.get(id)!))) &&
      (!route.sourcePort || trace.connected_source_port_ids.some(id => sourcePortName(id, portContext) === route.sourcePort)))
      .map(trace => ({ trace, endpoints: trace.connected_source_port_ids.filter(id => endpoints.has(id)).length }))
    // A global trunk can touch a constrained capacitor pad. Only an explicit
    // owner distinguishes its local one-pin branch; length must not decide this.
    const constraints = matches.filter(({ trace, endpoints }) => hasRoutingConstraint(trace) &&
      endpoints === trace.connected_source_port_ids.length && (route.sourcePort || endpoints > 1))
    if (constraints.length > 1)
      throw new Error(`Route ${index} (${route.net}) has ambiguous constrained source traces`)
    if (route.sourcePort && matches.some(({ trace }) => hasRoutingConstraint(trace)) && !constraints.length)
      throw new Error(`Route ${index} (${route.net}) does not contact every endpoint of its sourcePort constraint`)
    // A pour-only pad is physically connected but cannot represent a trace
    // endpoint in native contiguity checks. Prefer a routed pin on the same net.
    const unconstrained = matches.filter(({ trace }) => !hasRoutingConstraint(trace)).sort((a, b) => b.endpoints - a.endpoints ||
      countRoutedTracePorts(b.trace, routedPorts) - countRoutedTracePorts(a.trace, routedPorts) ||
      (a.trace.display_name ?? a.trace.source_trace_id).localeCompare(b.trace.display_name ?? b.trace.source_trace_id))
    const trace = (constraints[0] ?? unconstrained[0])?.trace
    if (!trace) throw new Error(`Route ${index} (${route.net}) has no matching original source trace; constrained branches require sourcePort`)
    return { ...route, sourceTraceId: trace.source_trace_id, sourceTraceKey: JSON.stringify([
      trace.connected_source_port_ids.map(id => sourcePortName(id, portContext)).sort(),
      trace.connected_source_net_ids.map(id => nets.find(net => net.source_net_id === id)?.name).sort(),
      trace.max_length ?? null, trace.max_via_count ?? null,
    ]) }
  })
  const result = { ...copper, routes }
  assertCopperAssociations(circuit, result)
  return result
}
