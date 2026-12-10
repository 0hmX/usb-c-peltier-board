import { cju } from "@tscircuit/circuit-json-util"
import { describe, expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { analyzePhysicalCopper, sourceConnectivity } from "./helpers/physical-copper"

import { physicalCopperFixture } from "./helpers/physical-copper-fixture"
import { physicalCopperTrace } from "./helpers/physical-copper-trace"
import { physicalCopperVia } from "./helpers/physical-copper-via"
import { pourRing } from "./helpers/pour-ring"

describe("physical copper connectivity oracle", () => {
  test("logical net and trace IDs do not connect isolated copper islands", () => {
    const baseline = physicalCopperFixture(), expected = sourceConnectivity(baseline)
    expect(analyzePhysicalCopper(baseline, expected).disconnected).toHaveLength(1)
    expect(analyzePhysicalCopper([...baseline, physicalCopperTrace({ x0: 0, x1: 0.7 }), physicalCopperTrace({ x0: 1.3, x1: 2 })], expected).disconnected).toHaveLength(1)
  })
  test("real copper joins required pins and ignores a genuinely unused pin", () => {
    const result = analyzePhysicalCopper([...physicalCopperFixture(), physicalCopperTrace()])
    expect(result.disconnected).toEqual([])
    expect(result.shorts).toEqual([])
    expect(result.requiredPortCount).toBe(2)
    expect(result.ignoredNcPortCount).toBe(1)
  })
  test("current package flow-through conductors preserve the original source net partition", () => {
    const baseline = physicalCopperFixture()
    const pin = cju(baseline).source_port.get("s1")!
    pin.source_component_id = "c0"
    pin.pin_number = 2
    const expected = sourceConnectivity(baseline)
    const current = [...baseline, { type: "source_component_internal_connection", source_component_id: "c0",
      source_port_ids: ["s0", "s1"] }] as AnyCircuitElement[]
    expect(sourceConnectivity(current).signature).toBe(expected.signature)
    expect(analyzePhysicalCopper(baseline, expected).disconnected).toHaveLength(1)
    expect(analyzePhysicalCopper(current, expected).disconnected).toEqual([])
  })
  test("bottom copper cannot contact top-only pads", () => {
    expect(analyzePhysicalCopper([...physicalCopperFixture(), physicalCopperTrace({ layer: "bottom" })]).disconnected).toHaveLength(1)
  })
  test("top-to-bottom barrels connect inner copper and arbitrary via IDs count", () => {
    const result = analyzePhysicalCopper([...physicalCopperFixture(), physicalCopperVia(0), physicalCopperVia(2), physicalCopperTrace({ layer: "inner1" })])
    expect(result.disconnected).toEqual([])
    expect(result.metricsForNet("SIGNAL")).toEqual({ traceLengthMm: 2, viaCount: 2 })
  })
  test("native wire-to-via points include the copper leading into and out of a barrel", () => {
    const json = physicalCopperFixture()
    cju(json).pcb_smtpad.get("pad1")!.layer = "bottom"
    const routed: any = { type: "pcb_trace", pcb_trace_id: "implicit", route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      { route_type: "via", x: 1, y: 0, from_layer: "top", to_layer: "bottom" },
      { route_type: "wire", x: 2, y: 0, width: 0.2, layer: "bottom" },
    ] }
    const result = analyzePhysicalCopper([...json, physicalCopperVia(1), routed])
    expect(result.disconnected).toEqual([])
    expect(result.unanchoredCopper).toEqual([])
    expect(result.metricsForNet("SIGNAL")).toEqual({ traceLengthMm: 2, viaCount: 1 })
  })
  test("through-pad paths require real plated copper between their two layers", () => {
    const json = physicalCopperFixture()
    cju(json).pcb_smtpad.get("pad1")!.layer = "bottom"
    const routed: any = { type: "pcb_trace", pcb_trace_id: "pad-path", route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      { route_type: "through_pad", start: { x: 0.8, y: 0 }, end: { x: 1.2, y: 0 }, start_layer: "top", end_layer: "bottom", width: 0.2 },
      { route_type: "wire", x: 2, y: 0, width: 0.2, layer: "bottom" },
    ] }
    expect(analyzePhysicalCopper([...json, routed]).disconnected).toHaveLength(1)
    const hole: any = { type: "pcb_plated_hole", pcb_plated_hole_id: "plated", shape: "circle", x: 1, y: 0,
      outer_diameter: 0.5, hole_diameter: 0.2, layers: ["top", "bottom"] }
    expect(analyzePhysicalCopper([...json, hole, routed]).disconnected).toEqual([])
  })
  test("a repeated wire endpoint inside a drilled via is not a floating copper disk", () => {
    const routed: any = { type: "pcb_trace", pcb_trace_id: "stub", route: [
      { route_type: "wire", x: 0, y: 0, width: 0.1, layer: "top" },
      { route_type: "wire", x: 1, y: 0, width: 0.1, layer: "top" },
      { route_type: "via", x: 1, y: 0, from_layer: "top", to_layer: "bottom" },
      { route_type: "wire", x: 1, y: 0, width: 0.1, layer: "bottom" },
    ] }
    expect(analyzePhysicalCopper([...physicalCopperFixture(), physicalCopperVia(1), routed]).unanchoredCopper).toEqual([])
  })
  test("a pour hole isolates copper inside it", () => {
    const pour: any = { type: "pcb_copper_pour", pcb_copper_pour_id: "pour", shape: "brep", layer: "top", source_net_id: "n",
      brep_shape: { outer_ring: pourRing([[-1, -1], [3, -1], [3, 1], [-1, 1]]),
        inner_rings: [pourRing([[1.5, -0.5], [2.5, -0.5], [2.5, 0.5], [1.5, 0.5]])] } }
    expect(analyzePhysicalCopper([...physicalCopperFixture(), pour]).disconnected).toHaveLength(1)
    pour.brep_shape.inner_rings = []
    expect(analyzePhysicalCopper([...physicalCopperFixture(), pour]).disconnected).toEqual([])
  })
  test("touching an NC pad is an unintended connection", () => {
    expect(analyzePhysicalCopper([...physicalCopperFixture(), physicalCopperTrace({ x0: 0, x1: 4 })]).shorts).toHaveLength(1)
  })
  test("source-net mutation remains visible even when copper connects the pins", () => {
    const baseline = physicalCopperFixture(), altered = structuredClone(baseline)
    cju(altered).source_trace.get("st1")!.connected_source_net_ids = []
    const result = analyzePhysicalCopper([...altered, physicalCopperTrace()], sourceConnectivity(baseline))
    expect(result.sourceSignature).not.toBe(sourceConnectivity(baseline).signature)
  })
  test("a 0.095 mm gap fails a 0.1 mm rule without a tolerance waiver", () => {
    const json = physicalCopperFixture()
    const pad = cju(json).pcb_smtpad.get("pad2")
    if (pad?.shape !== "rect") throw new Error("Missing rectangular fixture pad")
    pad.x = 2.695
    const violations = analyzePhysicalCopper(json).clearanceViolations
    expect(violations).toHaveLength(1)
    expect(violations[0]!.actual).toBeCloseTo(0.095, 9)
    expect(violations[0]!.minimum).toBe(0.1)
  })
})
