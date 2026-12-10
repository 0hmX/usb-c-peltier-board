import type { PcbTraceRoutePoint } from "circuit-json"

export type RouteKey = string

export const routeKey = (sourceTraceId: string | undefined, route: PcbTraceRoutePoint[]): RouteKey => JSON.stringify([
  sourceTraceId, route.map(point => point.route_type === "wire"
    ? ["wire", point.x, point.y, point.width, point.layer]
    : point.route_type === "via" ? ["via", point.x, point.y, point.from_layer, point.to_layer]
      : ["through_pad", point.start, point.end, point.width, point.start_layer, point.end_layer]),
])
