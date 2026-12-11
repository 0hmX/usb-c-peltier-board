import { beforeAll, expect, test } from "bun:test"
import { Circuit } from "tscircuit"
import { runAllPlacementChecks, runAllRoutingChecks } from "@tscircuit/checks"
import SensorStrip from "../rev2/sensor/sensor"
import routingData from "../rev2/sensor/routing-data.json"
import type { RoutedCopperProps } from "../src/board/routed-copper"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { assertCopperAssociations } from "./helpers/copper-associations"
import { analyzePhysicalCopper, drillSmtClearanceViolations } from "./helpers/physical-copper"

const circuit = new Circuit({ platform: { partsEngineDisabled: true } })
beforeAll(async () => {
  circuit.add(<SensorStrip />)
  await circuit.renderUntilSettled()
}, FIXTURE_RENDER_TIMEOUT)

test("sensor copper passes physical connectivity, spacing and drill checks", async () => {
  const json = circuit.getCircuitJson()
  const physical = analyzePhysicalCopper(json)
  assertCopperAssociations(json, routingData as RoutedCopperProps)
  expect(physical.missingPorts).toEqual([])
  expect(physical.disconnected).toEqual([])
  expect(physical.shorts).toEqual([])
  expect(physical.invalid).toEqual([])
  expect(physical.clearanceViolations).toEqual([])
  expect(drillSmtClearanceViolations(json)).toEqual([])
  expect(physical.minimumCopperEdgeClearance!).toBeGreaterThanOrEqual(1)
  // The JST SH side tabs are mechanical anchors with no electrical connection.
  const connectorTabs = circuit.db.pcb_smtpad.list().filter(pad => pad.port_hints?.some(hint => /^mount[12]$/.test(hint)))
    .map(pad => pad.pcb_smtpad_id).sort()
  expect(connectorTabs).toHaveLength(4)
  expect([...physical.unanchoredCopper].sort()).toEqual(connectorTabs)

  const drc = [...await runAllPlacementChecks(structuredClone(json)), ...await runAllRoutingChecks(structuredClone(json))]
  expect([...json, ...drc].filter(item => item.type.endsWith("_error"))).toEqual([])
}, FIXTURE_RENDER_TIMEOUT)

test("sensor mechanics and analog escapes preserve the local ground reference", () => {
  expect(circuit.db.pcb_board.list()[0]).toMatchObject({ width: 44, height: 26, num_layers: 4, thickness: 1.6 })
  const holes = circuit.db.pcb_hole.list()
  expect(holes).toHaveLength(2)
  for (const hole of holes) {
    if (hole.hole_shape !== "circle") throw new Error("Expected a circular mounting hole")
    expect(hole.hole_diameter).toBe(3.2)
    expect(Math.min(22 - Math.abs(hole.x), 13 - Math.abs(hole.y)) - hole.hole_diameter / 2).toBeGreaterThanOrEqual(3)
  }

  const ground = circuit.db.source_net.list().find(net => net.name === "GND")!
  expect(circuit.db.pcb_copper_pour.list().filter(pour => pour.layer === "inner1")).toMatchObject([
    { source_net_id: ground.source_net_id },
  ])
  const traces = circuit.db.pcb_trace.list()
  expect(traces.flatMap(trace => trace.route).some(point => point.route_type === "wire" && point.layer === "inner1")).toBe(false)

  for (const adc of ["U1", "U2"]) {
    for (const ref of ["REFP", "REFN"]) {
      const branch = circuit.db.source_trace.list().find(trace => trace.display_name?.startsWith(`${adc}.${ref} to C`))!
      const route = traces.find(trace => trace.source_trace_id === branch.source_trace_id)!.route
      expect(route.every(point => point.route_type === "wire" && point.layer === "top")).toBe(true)
    }
    for (let input = 0; input < 4; input++) {
      const branch = circuit.db.source_trace.list().find(trace => trace.display_name?.startsWith(`${adc}.AIN${input} to C`))!
      const route = traces.find(trace => trace.source_trace_id === branch.source_trace_id)!.route
      expect(route.filter(point => point.route_type === "via")).toHaveLength(1)
      expect(route.reduce((length, point, index) => {
        const prev = route[index - 1]
        return index === 0 || point.route_type === "through_pad" || !prev || prev.route_type === "through_pad"
          ? length : length + Math.hypot(point.x - prev.x, point.y - prev.y)
      }, 0)).toBeLessThan(3)
    }
  }
})
