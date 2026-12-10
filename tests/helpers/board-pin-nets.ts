import type { Circuit } from "tscircuit"
import { sourceConnectivity } from "./source-connectivity"
import { pinGroupNets } from "./pin-group-nets"

export const boardPinNets = (circuit: InstanceType<typeof Circuit>, pin: string) =>
  pinGroupNets(sourceConnectivity(circuit.getCircuitJson()).groups, pin) ?? []
