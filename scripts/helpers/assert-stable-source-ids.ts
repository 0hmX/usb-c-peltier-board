import type { AnyCircuitElement } from "circuit-json"
import { sourceIdSignature } from "./source-id-signature"

export function assertStableSourceIds(fast: AnyCircuitElement[], full: AnyCircuitElement[]) {
  // Pours affect implicit net numbering. Trace/port IDs stay exact; net names are stable.
  if (sourceIdSignature(fast) !== sourceIdSignature(full))
    throw new Error("Source trace IDs, pins, named nets, or constraints changed between renders")
}
