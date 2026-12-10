import type { Polygon } from "@flatten-js/core"
import type Flatbush from "flatbush"
import type { AnyCircuitElement, PcbPort } from "circuit-json"
import type { ExpectedConnectivity, PinKey, SourcePortId } from "../source-connectivity"
import type { Union } from "../union"

// Geometry tolerance only (1 nm), never a manufacturing-clearance exemption.
export const EPS = 1e-6
export type Element = AnyCircuitElement & Record<string, any>
type CircuitElementId = string
export type CopperId = string
export type CopperRootId = string
export type PcbComponentId = string
export type PcbPortId = string
export type Point2 = { x: number; y: number }
export type CopperNode = { shape: Polygon; layer: string; id: CopperId; type: string; port?: PinKey }
export type LayerIndex = { ids: number[]; index: Flatbush }
export type CopperGraph = {
  nodes: CopperNode[]
  union: Union
  portNodes: Map<PinKey, CopperRootId[]>
  segmentLengths: Map<CopperId, number>
  viaIds: Set<CopperId>
  expected: ExpectedConnectivity
}
export type CopperNetContext = {
  rootNets: Map<CopperRootId, string[]>
  elementsById: Map<CircuitElementId, Element>
  expectedNets: Map<PinKey, string[]>
  sourceToKey: Map<SourcePortId, PinKey>
  pcbPorts: Map<PcbPortId, PcbPort>
  expected: ExpectedConnectivity
}
