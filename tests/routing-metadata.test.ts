import { cju } from "@tscircuit/circuit-json-util"
import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { assertCopperAssociations } from "./helpers/copper-associations"
import { inspectThermalVias } from "./helpers/thermal-vias"
import { drillSmtClearanceViolations } from "./helpers/physical-copper"
import { thermalFixture } from "./helpers/thermal-fixture"
import { associationFixture } from "./helpers/association-fixture"
import { associationCopper } from "./helpers/association-copper"

test("only exact documented filled thermal pad/via pairs receive native exceptions", () => {
  const json = thermalFixture()
  const result = inspectThermalVias(json)
  expect(result.missing).toEqual([])
  expect(result.invalid).toEqual([])
  expect(result.allowedErrorIds.size).toBe(17)
  expect(result.allowedErrorIds.has("via_in_pad_-0.8,-15.8_U_MCU")).toBe(true)
  expect(result.allowedErrorIds.has("via_in_pad_-0.8,-15.8_TP_OUT")).toBe(false)
  const via = cju(json).pcb_via.list()[0]
  if (!via) throw new Error("Missing fixture via")
  via.source_net_id = "signal"
  expect(inspectThermalVias(json).invalid).toHaveLength(1)
  via.source_net_id = "gnd"
  via.hole_diameter = 0.4
  expect(inspectThermalVias(json).invalid).toHaveLength(1)
  via.hole_diameter = 0.3
  via.layers = ["top", "bottom"]
  expect(inspectThermalVias(json).invalid).toHaveLength(1)
})

test("drills require a 0.15mm solder-land web, including same-net vias and plated slots", () => {
  const pad = { type: "pcb_smtpad", pcb_smtpad_id: "pad", shape: "rect", x: 0, y: 0, width: 1, height: 1, layer: "top", source_net_id: "gnd" }
  const via = { type: "pcb_via", pcb_via_id: "via", x: 0.799, y: 0, hole_diameter: 0.3, outer_diameter: 0.6, source_net_id: "gnd" }
  const check = (hole: object) => drillSmtClearanceViolations([pad, hole] as AnyCircuitElement[])
  expect(check(via)[0]!.actual).toBeCloseTo(0.149)
  expect(check({ ...via, x: 0.8 })).toEqual([])
  expect(check({ ...via, x: 0 })[0]!.actual).toBe(0)
  const slot = { type: "pcb_plated_hole", pcb_plated_hole_id: "slot", x: 0.849, y: 0, hole_width: 0.4, hole_height: 0.2 }
  expect(check(slot)[0]!.actual).toBeCloseTo(0.149)
  expect(check({ ...slot, x: 0.85 })).toEqual([])
})

test("only the exact 17 thermal via-pad pairs waive the drill web", () => {
  const json = thermalFixture(), allowed = inspectThermalVias(json).allowedErrorIds
  expect(drillSmtClearanceViolations(json)).toHaveLength(17)
  expect(drillSmtClearanceViolations(json, allowed)).toEqual([])
  json.push({ type: "pcb_smtpad", pcb_smtpad_id: "unlisted-pad", shape: "rect", x: -0.8, y: -15.8,
    width: 0.1, height: 0.1, layer: "bottom" } as AnyCircuitElement)
  expect(drillSmtClearanceViolations(json, allowed)).toEqual([
    { drill: "-0.8,-15.8", pad: "unlisted-pad", actual: 0, minimum: 0.15 },
  ])
})

test("saved source associations retain the original pin, named net and constraints", () => {
  const json = associationFixture(), copper = associationCopper()
  expect(() => assertCopperAssociations(json, copper)).not.toThrow()
  copper.routes[0]!.sourceTraceId = "stale"
  expect(() => assertCopperAssociations(json, copper)).toThrow("source association")
  copper.routes[0]!.sourceTraceId = "t"
  const trace = cju(json).source_trace.list()[0]
  if (!trace) throw new Error("Missing fixture trace")
  trace.max_length = 3
  expect(() => assertCopperAssociations(json, copper)).toThrow("pin/constraint metadata")
})

test("a constrained source branch cannot be borrowed by a distant copper trunk", () => {
  const copper = associationCopper()
  copper.routes[0]!.route.forEach(p => { p.x += 5 })
  expect(() => assertCopperAssociations(associationFixture(), copper)).toThrow("unrelated branch")
})

test("constrained endpoints may land inside pad copper away from the center", () => {
  const copper = associationCopper()
  copper.routes[0]!.route[0]!.x = 0.25
  expect(() => assertCopperAssociations(associationFixture(), copper)).not.toThrow()
  copper.routes[0]!.route[0]!.x = 0.31
  expect(() => assertCopperAssociations(associationFixture(), copper)).toThrow("unrelated branch")
})

test("all pins of a constrained branch must be its physical endpoints", () => {
  const json = associationFixture(), copper = associationCopper()
  json.push(
    { type: "source_port", source_port_id: "s2", source_component_id: "c", pin_number: 2 } as AnyCircuitElement,
    { type: "pcb_port", pcb_port_id: "p2", source_port_id: "s2", x: 2, y: 0, layers: ["top"] } as AnyCircuitElement,
    { type: "pcb_smtpad", pcb_smtpad_id: "pad2", pcb_port_id: "p2", shape: "rect", x: 2, y: 0, width: 0.6, height: 0.6, layer: "top" } as AnyCircuitElement)
  const trace = cju(json).source_trace.list()[0]
  if (!trace) throw new Error("Missing fixture trace")
  trace.connected_source_port_ids.push("s2")
  copper.routes[0]!.sourceTraceKey = JSON.stringify([["IC.pin1", "IC.pin2"], ["N"], 2, null])
  expect(() => assertCopperAssociations(json, copper)).toThrow("unrelated branch")
  copper.routes[0]!.route[1]!.x = 2
  expect(() => assertCopperAssociations(json, copper)).not.toThrow()
  copper.routes[0]!.sourcePort = "IC.pin3"
  expect(() => assertCopperAssociations(json, copper)).toThrow("does not own its endpoint")
})
