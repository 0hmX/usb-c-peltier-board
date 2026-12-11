import { beforeAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Circuit } from "tscircuit"
import Rev2Power from "../rev2/power"
import routingData from "../rev2/power/routing-data.json"
import type { RoutedCopperProps } from "../src/board/routed-copper"
import { assertCopperAssociations } from "./helpers/copper-associations"
import { analyzePhysicalCopper } from "./helpers/physical-copper"

const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
let physical: ReturnType<typeof analyzePhysicalCopper>

beforeAll(async () => {
  circuit.add(<Rev2Power routingDisabled />)
  await circuit.renderUntilSettled()
  physical = analyzePhysicalCopper(circuit.getCircuitJson())
}, 120_000)

test("Power PCB preserves the schematic net partition and route associations", () => {
  expect(createHash("sha256").update(physical.sourceSignature).digest("hex"))
    .toBe("39a1dc7af680f776df2a61fa3848460f53be2064157b04c1bb6e1f1e75729903")
  expect(physical.requiredPortCount).toBe(1241)
  expect(physical.ignoredNcPortCount).toBe(75)
  assertCopperAssociations(circuit.getCircuitJson(), routingData as RoutedCopperProps)
})

test("Power PCB copper clears the board outline and has no shorts", () => {
  expect(physical.missingPorts).toEqual([])
  expect(physical.shorts).toEqual([])
  expect(physical.invalid).toEqual([])
  expect(physical.unanchoredCopper).toEqual([])
  expect(physical.clearanceViolations).toEqual([])
  expect(physical.minimumCopperEdgeClearance).toBeGreaterThanOrEqual(1)
  const { db } = circuit
  const board = db.pcb_board.list()[0]!
  expect([board.width, board.height, board.num_layers]).toEqual([94, 84, 4])
  const ground = db.source_net.getWhere({ name: "GND" })!
  expect(db.pcb_copper_pour.list().filter(pour => pour.layer === "inner1"))
    .toMatchObject([{ source_net_id: ground.source_net_id }])
  expect(db.pcb_trace.list().every(trace => trace.route.every(point =>
    point.route_type !== "wire" || point.layer !== "inner1"))).toBe(true)
})

test("the input power chain and each bridge's main current and sense takeoff paths have physical copper", () => {
  const join = (net: string, ...pins: string[]) => {
    const group = physical.groups.find(group => group.nets.includes(net))
    expect(group?.islands.some(island => pins.every(pin => island.includes(pin as typeof island[number])))).toBe(true)
  }
  join("VBUS_PORT", "J_PD.3", "J_PD.7", "J_PD.10", "J_PD.15", "F_PD.1")
  join("VBUS_FUSED_RAW", "F_PD.2", "D_VBUS_TVS.1", "Q_BFET.1", "Q_BFET.2", "Q_BFET.3")
  join("EFUSE_IN", "Q_BFET.5", "U_EFUSE.1", "U_EFUSE.2")
  join("VBUS_ATTACH", "U_EFUSE.17", "U_EFUSE.18", "R_PD_SHUNT.1")
  join("PD_SWITCH_IN", "R_PD_SHUNT.2", "Q_PD_IN.5")
  join("PD_SWITCH_SRC", "Q_PD_IN.1", "Q_PD_IN.2", "Q_PD_IN.3", "Q_PD_OUT.1", "Q_PD_OUT.2", "Q_PD_OUT.3")
  for (const channel of ["CH1", "CH2"]) {
    const inChannel = (net: string, ...pins: string[]) => join(`${channel}_${net}`, ...pins.map(pin => `${channel}_${pin}`))
    for (const leg of ["A", "B"]) {
      join("VBUS_QUAL", "Q_PD_OUT.5", `${channel}_C_BRIDGE_${leg}.1`, `${channel}_Q_HI_${leg}.5`)
      inChannel(`SW${leg}`, `Q_HI_${leg}.1`, `Q_HI_${leg}.2`, `Q_HI_${leg}.3`, `Q_LO_${leg}.5`, `L_${leg}.1`)
    }
    inChannel("FILT_A", "L_A.2", "R_SHUNT.1", "R_KELVIN_P.1")
    inChannel("TEC_A", "R_SHUNT.2", "R_KELVIN_N.1", "J_TEC.1")
    inChannel("TEC_B", "L_B.2", "J_TEC.2")
    inChannel("KELVIN_P", "R_KELVIN_P.2", "U_MON_A.10", "U_SENSE.8")
    inChannel("KELVIN_N", "R_KELVIN_N.2", "U_MON_A.9", "U_SENSE.1")
  }
})

test.todo("all Power PCB nets have continuous physical copper")
