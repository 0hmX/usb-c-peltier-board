import type { AnyCircuitElement } from "circuit-json"
import { cju } from "@tscircuit/circuit-json-util"
import Flatbush from "flatbush"
import { Union } from "./union"
import { sourceConnectivity } from "./source-connectivity"
import type { PinKey } from "./source-connectivity"
import { EPS, type CopperId, type CopperNode, type CopperRootId, type Element, type LayerIndex } from "./physical-copper/types"
import { addCopperNode } from "./physical-copper/add-copper-node"
import { append } from "./physical-copper/append"
import { padShape } from "./physical-copper/pad-shape"
import { pourShape } from "./physical-copper/pour-shape"
import { stroke } from "./physical-copper/stroke"
import { touches } from "./physical-copper/touches"
import { viaCovers } from "./physical-copper/via-covers"
import { copperNet } from "./physical-copper/copper-net"
import { hasForeignCopperWithin } from "./physical-copper/has-foreign-copper-within"
import { copperForNet } from "./physical-copper/copper-for-net"
import { metricsForNet } from "./physical-copper/metrics-for-net"
import { gapBetweenNets } from "./physical-copper/gap-between-nets"
import { bottomSmdToPthGaps } from "./physical-copper/bottom-smd-to-pth-gaps"

export function analyzePhysicalCopper(json: AnyCircuitElement[], expected = sourceConnectivity(json)) {
  const db = cju(json), current = sourceConnectivity(json)
  const elements = json as Element[]
  const board = db.pcb_board.list()[0]
  if (!board) throw new Error("Missing board")
  const stack = ["top", ...Array.from({ length: board.num_layers - 2 }, (_, i) => `inner${i + 1}`), "bottom"]
  const components = new Map(db.pcb_component.list().map(e => [e.pcb_component_id, e]))
  const pcbPorts = new Map(db.pcb_port.list().map(e => [e.pcb_port_id, e]))
  const sourceToKey = new Map([...current.ports].map(([key, id]) => [id, key]))
  const nodes: CopperNode[] = [], union = new Union(), portNodes = new Map<PinKey, CopperRootId[]>()
  const segmentLengths = new Map<CopperId, number>(), viaIds = new Set<CopperId>(), invalid: string[] = []
  const nodeContext = { stack, nodes, union, portNodes }
  const drilledCopper = [...db.pcb_via.list(), ...db.pcb_plated_hole.list()] as Element[]
  for (const e of elements) {
    if (e.type === "pcb_smtpad" || e.type === "pcb_plated_hole" || e.type === "pcb_via") {
      const shape = padShape(e, components), id = e[`${e.type}_id`]
      let layers: string[] = e.type === "pcb_smtpad" ? [e.layer] : e.layers ?? [e.from_layer ?? "top", e.to_layer ?? "bottom"]
      if (e.type !== "pcb_smtpad") {
        const indices = layers.map((layer: string) => stack.indexOf(layer))
        if (indices.includes(-1)) throw new Error(`Unknown barrel layer: ${id}`)
        layers = stack.slice(Math.min(...indices), Math.max(...indices) + 1)
      }
      const port = sourceToKey.get(pcbPorts.get(e.pcb_port_id ?? "")?.source_port_id ?? "")
      const ids = layers.map((layer: string) => addCopperNode({ shape, layer, id, type: e.type, port }, nodeContext))
      if (e.type !== "pcb_smtpad") union.join(ids)
      if (e.type === "pcb_via") viaIds.add(id)
    } else if (e.type === "pcb_copper_pour") {
      const shape = pourShape(e)
      if (!shape.isValid()) invalid.push(e.pcb_copper_pour_id)
      addCopperNode({ shape, layer: e.layer, id: e.pcb_copper_pour_id, type: e.type }, nodeContext)
    } else if (e.type === "pcb_trace") {
      for (let i = 1; i < e.route.length; i++) {
        const a = e.route[i - 1], b = e.route[i]
        if (a.route_type === "via" && b.route_type === "via") continue
        const aPoint = a.route_type === "through_pad" ? a.end : a
        const bPoint = b.route_type === "through_pad" ? b.start : b
        const aEnd = a.route_type === "wire" ? a.layer : a.route_type === "via" ? undefined : a.end_layer
        const bStart = b.route_type === "wire" ? b.layer : b.route_type === "via" ? undefined : b.start_layer
        const aLayer = aEnd ?? bStart!
        // A via plates every layer between from_layer and to_layer (through vias span the stack).
        if ((aEnd && bStart && aEnd !== bStart) || !viaCovers(a, { stack, layer: aLayer }) || !viaCovers(b, { stack, layer: aLayer }))
          throw new Error(`Unplated layer transition: ${e.pcb_trace_id}`)
        // Native routes may omit repeated wire points at a via or pad boundary.
        // The pad itself must exist as real copper; metadata cannot bridge it.
        const aWidth = a.route_type !== "via" ? a.width : b.route_type !== "via" ? b.width : 0
        const bWidth = b.route_type !== "via" ? b.width : aWidth
        const length = Math.hypot(bPoint.x - aPoint.x, bPoint.y - aPoint.y)
        // A repeated endpoint entirely inside a drill leaves no fabricated
        // copper disk. The annular via/pad already models its real copper.
        if (length <= EPS && drilledCopper.some(hole => hole.hole_diameter &&
          Math.hypot(aPoint.x - hole.x, aPoint.y - hole.y) + Math.max(aWidth, bWidth) / 2 <= hole.hole_diameter / 2 + EPS)) continue
        const id = `${e.pcb_trace_id}:segment${i - 1}`
        const shape = stroke({ a: aPoint, b: bPoint, r1: aWidth / 2, r2: e.route_thickness_mode === "interpolated" ? bWidth / 2 : aWidth / 2 })
        addCopperNode({ shape, layer: aLayer, id, type: e.type }, nodeContext)
        segmentLengths.set(id, length)
      }
    }
  }
  for (const ids of portNodes.values()) union.join(ids)
  // Preserve original package metal (USB shells) and include verified conductors
  // added to current component definitions (USBLC6 flow-through pins). Desired
  // electrical nets still come exclusively from the immutable expected graph.
  for (const keys of [...expected.internalKeys, ...current.internalKeys]) union.join(keys.flatMap(key => portNodes.get(key) ?? []))
  const layerIndices: LayerIndex[] = []
  for (const layer of stack) {
    const ids = nodes.flatMap((node, i) => node.layer === layer ? [i] : [])
    if (!ids.length) continue
    const index = new Flatbush(ids.length)
    for (const id of ids) { const b = nodes[id]!.shape.box; index.add(b.xmin, b.ymin, b.xmax, b.ymax) }
    index.finish()
    layerIndices.push({ ids, index })
    ids.forEach((id, i) => {
      const a = nodes[id]!.shape, b = a.box
      for (const j of index.search(b.xmin - EPS, b.ymin - EPS, b.xmax + EPS, b.ymax + EPS))
        if (j > i && touches(a, nodes[ids[j]!]!.shape)) union.join([String(id), String(ids[j])])
    })
  }
  const expectedNets = new Map<PinKey, string[]>(), groups = [], disconnected = []
  let requiredPortCount = 0, ignoredNcPortCount = 0
  for (const group of expected.groups) {
    for (const key of group.ports) expectedNets.set(key, group.nets)
    if (!group.nets.length && group.ports.length === 1) { ignoredNcPortCount++; continue }
    requiredPortCount += group.ports.length
    const islands = new Map<CopperRootId, PinKey[]>()
    for (const port of group.ports) append(islands, { key: portNodes.has(port) ? union.root(portNodes.get(port)![0]!) : `missing:${port}`, entry: port })
    const result = { ...group, islands: [...islands.values()] }
    groups.push(result)
    if (islands.size > 1) disconnected.push(result)
  }
  const physicalGroups = new Map<CopperRootId, PinKey[]>()
  for (const [port, ids] of portNodes) if (expected.ports.has(port)) append(physicalGroups, { key: union.root(ids[0]!), entry: port })
  const shorts = [...physicalGroups.values()].flatMap(ports => {
    const nets = [...new Set(ports.map(port => expectedNets.get(port)?.join(",") || `NC:${port}`))]
    return nets.length > 1 ? [{ nets, ports }] : []
  })
  // Resolve copper nets only through physical contact with original pins. A
  // short cannot redefine the intended source nets: shorts above fail first.
  const rootNets = new Map([...physicalGroups].map(([root, ports]) => [root,
    [...new Set(ports.map(port => expectedNets.get(port)?.join(",") || `NC:${port}`))]]))
  const elementsById = new Map(elements.map(e => [e[`${e.type}_id`], e]))
  const netContext = { rootNets, elementsById, expectedNets, sourceToKey, pcbPorts, expected }
  const graph = { nodes, union, portNodes, segmentLengths, viaIds, expected }
  const padGap = board.min_pad_edge_to_pad_edge_clearance ?? 0.1
  const traceGap = board.min_trace_to_pad_edge_clearance ?? 0.1
  const traceTraceGap = (board as typeof board & { min_trace_to_trace_clearance?: number }).min_trace_to_trace_clearance ?? traceGap
  const viaGap = board.min_via_edge_to_pad_edge_clearance ?? padGap
  const maxGap = Math.max(padGap, traceGap, traceTraceGap, viaGap)
  const clearanceViolations: { a: string; b: string; layer: string; actual: number; minimum: number }[] = []
  const checkedPairs = new Set<string>()
  for (const { ids, index } of layerIndices) ids.forEach((id, i) => {
    const a = nodes[id]!, box = a.shape.box, aRoot = union.root(String(id))
    for (const j of index.search(box.xmin - maxGap, box.ymin - maxGap, box.xmax + maxGap, box.ymax + maxGap)) {
      if (j <= i) continue
      const b = nodes[ids[j]!]!, bRoot = union.root(String(ids[j]))
      const aNet = copperNet({ node: a, root: aRoot }, netContext), bNet = copperNet({ node: b, root: bRoot }, netContext)
      if (aRoot === bRoot || (aNet && aNet === bNet)) continue
      const pair = [a.id, b.id].sort().join("|")
      if (checkedPairs.has(pair)) continue
      const minimum = a.type === "pcb_trace" && b.type === "pcb_trace" ? traceTraceGap
        : a.type === "pcb_trace" || b.type === "pcb_trace" ? traceGap
        : a.type === "pcb_via" || b.type === "pcb_via" ? viaGap : padGap
      const actual = a.shape.distanceTo(b.shape)[0]
      if (actual < minimum - EPS) {
        clearanceViolations.push({ a: a.id, b: b.id, layer: a.layer, actual, minimum })
        checkedPairs.add(pair)
      }
    }
  })
  const unanchoredCopper = [...new Set(nodes.filter((_, i) => !physicalGroups.has(union.root(String(i)))).map(node => node.id))]
  const { width, height, center } = board
  const minimumCopperEdgeClearance = width && height ? nodes.reduce((clearance, { shape }) => {
    const { xmin, ymin, xmax, ymax } = shape.box
    return Math.min(clearance, xmin - (center.x - width / 2), center.x + width / 2 - xmax,
      ymin - (center.y - height / 2), center.y + height / 2 - ymax)
  }, Infinity) : undefined
  return { requiredPortCount, ignoredNcPortCount, groups, disconnected, shorts, invalid, unanchoredCopper,
    clearanceViolations, minimumCopperEdgeClearance,
    missingPorts: [...expected.ports.keys()].filter(port => !portNodes.has(port)),
    sourceSignature: current.signature,
    metricsForNet: (name: string) => metricsForNet(name, graph),
    copperForNet: (name: string) => copperForNet(name, graph),
    gapBetweenNets: (nets: { a: string; b: string; layer?: string }) => gapBetweenNets(nets, graph),
    bottomSmdToPthGaps: (minimum: number) => bottomSmdToPthGaps(minimum, nodes),
    hasForeignCopperWithin: (id: string, gap: number) => hasForeignCopperWithin({ id, gap }, { nodes, union, layerIndices, netContext }),
  }
}
