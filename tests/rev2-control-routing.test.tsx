import { beforeAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { runAllPlacementChecks, runAllRoutingChecks } from "@tscircuit/checks"
import { Circuit } from "tscircuit"
import ControlModule from "../rev2/control"
import routingData from "../rev2/control/routing-data.json"
import type { RoutedCopperProps } from "../src/board/routed-copper"
import { assertCopperAssociations } from "./helpers/copper-associations"
import { analyzePhysicalCopper, drillSmtClearanceViolations, sourceConnectivity } from "./helpers/physical-copper"
import { disk } from "./helpers/physical-copper/disk"
import { stroke } from "./helpers/physical-copper/stroke"
import { touches } from "./helpers/physical-copper/touches"
import { padShape } from "./helpers/physical-copper/pad-shape"
import { pourShape } from "./helpers/physical-copper/pour-shape"

// Guard the remaining draft opens while routing is in progress.
const openPins = [
  ["LED_RUN_DRIVE", "U_MCU.8"],
  ["MCU_INTERLOCK_OK_N", "U_MCU.31"],
] as const

let circuit: InstanceType<typeof Circuit>
let physical: ReturnType<typeof analyzePhysicalCopper>

beforeAll(async () => {
  circuit = new Circuit({ platform: { partsEngineDisabled: true, schematicDisabled: true } })
  circuit.add(<ControlModule />)
  await circuit.renderUntilSettled()
  physical = analyzePhysicalCopper(circuit.getCircuitJson())
}, 90_000)

test("the Control copper preserves the schematic and confines the draft opens to the documented pins", () => {
  const json = circuit.getCircuitJson()
  expect(createHash("sha256").update(sourceConnectivity(json).signature).digest("hex"))
    .toBe("0d41f849a4b029154711c6d66d3eed4e91219f906bd99d543ccda635a93b1049")
  assertCopperAssociations(json, routingData as RoutedCopperProps)
  expect(physical.requiredPortCount).toBe(371)
  expect(physical.groups).toHaveLength(79)
  expect(physical.ignoredNcPortCount).toBe(20)
  expect(physical.missingPorts).toEqual([])
  expect(physical.disconnected.map(group => group.nets[0]).sort()).toEqual(openPins.map(([net]) => net))
  for (const [net, pin] of openPins) {
    const group = physical.disconnected.find(entry => entry.nets.includes(net))!
    expect(group.islands).toHaveLength(2)
    expect(group.islands).toContainEqual([pin])
  }
  expect(physical.shorts).toEqual([])
  expect(physical.invalid).toEqual([])
  expect(physical.unanchoredCopper).toEqual([])
  expect(physical.clearanceViolations).toEqual([])
  expect(physical.minimumCopperEdgeClearance!).toBeGreaterThanOrEqual(1 - 1e-6)
})

test("the stack reserves L2 for one ground plane and the clock stays on the top layer", () => {
  const [board] = circuit.db.pcb_board.list()
  expect([board!.width, board!.height, board!.num_layers, board!.thickness]).toEqual([44, 42, 4, 1.6])
  expect(circuit.db.pcb_hole.list().filter(hole => hole.hole_shape === "circle" && hole.hole_diameter === 3.2)).toHaveLength(3)
  const ground = circuit.db.source_net.list().find(net => net.name === "GND")!
  const inner1 = circuit.db.pcb_copper_pour.list().filter(pour => pour.layer === "inner1")
  expect(inner1.map(pour => pour.source_net_id)).toEqual([ground.source_net_id])
  expect(routingData.routes.filter(({ net, route }) => net !== "GND" &&
    route.some(point => "layer" in point && point.layer === "inner1"))).toEqual([])
  for (const name of ["XIN", "XOUT", "XOUT_CRYSTAL"]) {
    const paths = routingData.routes.filter(route => route.net === name)
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every(({ route }) => route.every(point => "layer" in point && point.layer === "top"))).toBe(true)
    expect(physical.metricsForNet(name).traceLengthMm).toBeLessThanOrEqual(10)
  }
})

test("both USB orientations use balanced copper paths with no signal vias", () => {
  for (const prefix of ["PROGRAM_USB", "USB_SW", "RP_USB"]) {
    const positive = physical.metricsForNet(`${prefix}_DP`)
    const negative = physical.metricsForNet(`${prefix}_DM`)
    expect([positive.viaCount, negative.viaCount]).toEqual([0, 0])
    expect(Math.abs(positive.traceLengthMm - negative.traceLengthMm)).toBeLessThanOrEqual(0.25)
    for (const suffix of ["DP", "DM"]) {
      const paths = routingData.routes.filter(route => route.net === `${prefix}_${suffix}`)
      expect(paths.some(({ route }) => route.some(point => "width" in point && point.width === 0.24))).toBe(true)
    }
  }
})

test("native DRC verifies Control geometry and reports only the known connectivity issues", async () => {
  const original = circuit.getCircuitJson()
  const strict = structuredClone(original)
  const board = strict.find(element => element.type === "pcb_board")!
  board.is_via_in_pad_allowed = false
  const mcu = circuit.db.source_component.list().find(component => component.name === "U_MCU")!
  const groundPort = circuit.db.source_port.list().find(port => port.source_component_id === mcu.source_component_id && port.pin_number === 57)!
  const pcbPort = circuit.db.pcb_port.list().find(port => port.source_port_id === groundPort.source_port_id)!
  const groundPad = circuit.db.pcb_smtpad.list().find(pad => pad.pcb_port_id === pcbPort.pcb_port_id)!
  const ground = circuit.db.source_net.list().find(net => net.name === "GND")!
  const capped = circuit.db.pcb_via.list().filter(via => via.tented_on_top === false || via.tented_on_bottom === false)
  expect(capped.map(via => `${via.x},${via.y}`).sort()).toEqual(["-0.3,-1.3", "-0.3,-2.7", "-1.7,-1.3", "-1.7,-2.7"])
  expect(capped.every(via => via.source_net_id === ground.source_net_id && via.hole_diameter === 0.3)).toBe(true)
  const allowed = new Set(capped.map(via => `via_in_pad_${via.pcb_via_id}_${groundPad.pcb_smtpad_id}`))
  expect(drillSmtClearanceViolations(original, allowed)).toEqual([])
  const native = [
    ...await runAllPlacementChecks(structuredClone(strict)),
    ...await runAllRoutingChecks(strict),
  ]
  // See experiments/circular-keepout-trace.tsx for the native DRC false positive.
  // Confirm the 7.5 mm circles in the authored stack against physical copper.
  const mounts = circuit.db.pcb_keepout.list().filter(keepout => keepout.shape === "circle")
  expect(mounts).toHaveLength(3)
  const components = new Map(circuit.db.pcb_component.list().map(component => [component.pcb_component_id, component]))
  const fixedCopper = [
    ...circuit.db.pcb_smtpad.list(),
    ...circuit.db.pcb_plated_hole.list(),
    ...circuit.db.pcb_via.list(),
  ].map(pad => ({ id: pad.type === "pcb_via" ? pad.pcb_via_id : pad.type === "pcb_smtpad" ? pad.pcb_smtpad_id : pad.pcb_plated_hole_id, shape: padShape(pad, components) }))
  const traces = circuit.db.pcb_trace.list().flatMap(trace => trace.route.slice(1).flatMap((end, index) => {
    const start = trace.route[index]!
    if (start.route_type !== "wire" || end.route_type !== "wire") throw new Error("Expected separate through vias")
    return { id: trace.pcb_trace_id, shape: stroke({ a: start, b: end, r1: start.width / 2,
      r2: trace.route_thickness_mode === "interpolated" ? end.width / 2 : start.width / 2 }) }
  }))
  const pours = circuit.db.pcb_copper_pour.list().map(pour => ({ id: pour.pcb_copper_pour_id, shape: pourShape(pour) }))
  for (const mount of mounts) {
    expect(mount.radius).toBeGreaterThanOrEqual(3.75)
    const keepout = disk(mount.center, 3.75 - 1e-6)
    expect([...fixedCopper, ...traces, ...pours].filter(({ shape }) => touches(shape, keepout)).map(({ id }) => id)).toEqual([])
  }
  const mountIds = mounts.map(mount => mount.pcb_keepout_id)
  const allowKnownOpen = (element: typeof native[number]) => element.type === "pcb_port_not_connected_error" &&
    openPins.some(([net]) => element.message.includes(`net [${net}]`))
  const allowedNative = (element: typeof native[number]) => allowKnownOpen(element) ||
    (element.type === "pcb_placement_error" && allowed.has(element.pcb_placement_error_id)) ||
    (element.type === "pcb_trace_error" &&
      mountIds.some(id => element.pcb_trace_error_id === `overlap_${element.pcb_trace_id}_${id}`))
  const allowedMessages = new Set(native.flatMap(element => allowedNative(element) && "message" in element ? [element.message] : []))
  const errors = [
    ...native.filter(element => element.type.endsWith("_error") && !allowedNative(element)),
    ...original.filter(element => element.type.endsWith("_error") &&
      !((element.type === "pcb_trace_error" || element.type === "pcb_placement_error" || element.type === "pcb_port_not_connected_error") &&
        allowedMessages.has(element.message))),
  ]
  expect(errors).toEqual([])
}, 120_000)

test("the new DVDD and flash branches are short", () => {
  const port = (name: string, pin: number) => {
    const component = circuit.db.source_component.list().find(part => part.name === name)!
    const source = circuit.db.source_port.list().find(port =>
      port.source_component_id === component.source_component_id && port.pin_number === pin)!
    return circuit.db.pcb_port.list().find(port => port.source_port_id === source.source_port_id)!
  }
  const regulatorLoad = port("U_MCU", 50)
  const bypass = port("C_DVDD50", 1)
  const dvdd = routingData.routes.find(({ net, route }) => {
    if (net !== "RP_CORE_1V1") return false
    const start = route[0]!
    const end = route[route.length - 1]!
    return Math.hypot(start.x - regulatorLoad.x, start.y - regulatorLoad.y) < 0.001 &&
      Math.hypot(end.x - bypass.x, end.y - bypass.y) < 0.001
  })
  expect(dvdd).toBeDefined()
  expect(dvdd!.route.every(point => point.layer === "top")).toBe(true)
  const length = dvdd!.route.slice(1).reduce((sum, point, index) => {
    const previous = dvdd!.route[index]!
    return sum + Math.hypot(point.x - previous.x, point.y - previous.y)
  }, 0)
  expect(length).toBeLessThanOrEqual(1.8)
  const sd3 = physical.metricsForNet("QSPI_SD3")
  expect(sd3.viaCount).toBe(2)
  expect(sd3.traceLengthMm).toBeLessThanOrEqual(15)
  for (const net of ["QSPI_SD0", "QSPI_SCLK"]) {
    expect(Math.abs(sd3.traceLengthMm - physical.metricsForNet(net).traceLengthMm)).toBeLessThanOrEqual(4.5)
  }
})
