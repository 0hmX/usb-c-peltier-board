import type { PcbTraceRoutePoint } from "circuit-json"

export const viaCovers = (via: PcbTraceRoutePoint, { stack, layer }: { stack: string[]; layer: string }) => via.route_type !== "via" ||
        Math.min(stack.indexOf(via.from_layer), stack.indexOf(via.to_layer)) <= stack.indexOf(layer) &&
        stack.indexOf(layer) <= Math.max(stack.indexOf(via.from_layer), stack.indexOf(via.to_layer))
