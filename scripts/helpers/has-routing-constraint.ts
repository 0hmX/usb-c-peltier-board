import type { SourceTrace } from "circuit-json"

export const hasRoutingConstraint = (trace: SourceTrace) => trace.max_length !== undefined || trace.max_via_count !== undefined
