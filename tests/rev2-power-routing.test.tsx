import { beforeAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Circuit } from "tscircuit"
import Rev2Power from "../rev2/power"
import routingData from "../rev2/power/routing-data.json"
import type { RoutedCopperProps } from "../src/board/routed-copper"
import { assertCopperAssociations } from "./helpers/copper-associations"
import { analyzePhysicalCopper, drillSmtClearanceViolations } from "./helpers/physical-copper"

const copper = routingData as RoutedCopperProps
const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
let physical: ReturnType<typeof analyzePhysicalCopper>

beforeAll(async () => {
  circuit.add(<Rev2Power routingDisabled />)
  await circuit.renderUntilSettled()
  physical = analyzePhysicalCopper(circuit.getCircuitJson())
}, 180_000)

test("Power PCB preserves the schematic net partition and route associations", () => {
  expect(createHash("sha256").update(physical.sourceSignature).digest("hex"))
    .toBe("6c60a4876042ec14e566d552428eb1b61d26b0a1624dd58a95857dcb9eead635")
  expect(physical.requiredPortCount).toBe(1191)
  expect(physical.ignoredNcPortCount).toBe(71)
  assertCopperAssociations(circuit.getCircuitJson(), copper)
}, 45_000)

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
  const splitRailIds = new Set(db.pcb_copper_pour.list().filter(pour => pour.layer === "inner2")
    .map(pour => pour.source_net_id))
  expect(db.source_net.list().filter(net => splitRailIds.has(net.source_net_id)).map(net => net.name).sort())
    .toEqual(["AUX_5V", "BIAS_12V", "LOGIC_3V3", "VBUS_QUAL"])
  expect(db.pcb_trace.list().every(trace => trace.route.every(point =>
    point.route_type !== "wire" || point.layer !== "inner1"))).toBe(true)
})

test("only the documented thermal arrays drill through SMT lands", () => {
  const { db } = circuit
  const vias = db.pcb_via.list()
  const pads = db.pcb_smtpad.list()
  const thermalPairs = new Set<string>()
  for (const site of copper.vias.filter(via => via.name?.startsWith("POFV_"))) {
    const matches = vias.filter(via => via.x === site.x && via.y === site.y)
    expect(matches).toHaveLength(1)
    const via = matches[0]!
    const net = db.source_net.getWhere({ name: site.net })
    expect(via.source_net_id).toBe(net?.source_net_id)
    expect([via.hole_diameter, via.outer_diameter, ...via.layers]).toEqual([0.3, 0.6, "top", "inner1", "inner2", "bottom"])
    const radius = via.outer_diameter / 2
    const lands = pads.filter(pad => pad.layer === "top" && pad.shape === "rect" &&
      Math.abs(pad.x - via.x) + radius <= pad.width / 2 + 1e-6 &&
      Math.abs(pad.y - via.y) + radius <= pad.height / 2 + 1e-6)
    expect(lands).toHaveLength(1)
    thermalPairs.add(`via_in_pad_${via.pcb_via_id}_${lands[0]!.pcb_smtpad_id}`)
  }
  expect(thermalPairs.size).toBe(83)
  const tented = vias.filter(via => via.tented_on_top && via.tented_on_bottom)
  expect(tented).toHaveLength(vias.length - thermalPairs.size)
  expect(drillSmtClearanceViolations(circuit.getCircuitJson(), thermalPairs)).toEqual([])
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
      join("GND", `${channel}_C_BRIDGE_${leg}.2`, `${channel}_Q_LO_${leg}.1`,
        `${channel}_Q_LO_${leg}.2`, `${channel}_Q_LO_${leg}.3`)
      inChannel(`SW${leg}`, `Q_HI_${leg}.1`, `Q_HI_${leg}.2`, `Q_HI_${leg}.3`, `Q_LO_${leg}.5`, `L_${leg}.1`)
    }
    inChannel("FILT_A", "L_A.2", "R_SHUNT.1", "R_KELVIN_P.1")
    inChannel("TEC_A", "R_SHUNT.2", "R_KELVIN_N.1", "J_TEC.1")
    inChannel("TEC_B", "L_B.2", "J_TEC.2")
    inChannel("KELVIN_P", "R_KELVIN_P.2", "U_MON_A.10", "U_SENSE.8")
    inChannel("KELVIN_N", "R_KELVIN_N.2", "U_MON_A.9", "U_SENSE.1")
  }
})

test("the newly routed Power signals have continuous physical copper", () => {
  const openNets = new Set(physical.disconnected.flatMap(group => group.nets))
  for (const net of [
    "AUX_FB", "CH1_CLAMP", "CH1_DAMP", "CH2_DAMP", "CH2_EN_A", "CH2_FILT_A",
    "CH2_ISENSE", "CH2_I_HIGH_OK", "CH2_TEC_A", "DUMP_SENSE", "EFUSE_SLEW",
    "HB_OK", "HB_QUAL", "HB_RT", "HB_RT_MID", "LINK_PRESENT_N", "PD_GATE_SINK",
    "PD_INHIBIT", "PD_VOUT", "THERM_OK", "THERM_SET", "VBUS_ATTACH",
  ]) {
    expect(openNets.has(net)).toBe(false)
  }
})

test.todo("all Power PCB nets have continuous physical copper", () => {
  expect(physical.disconnected).toEqual([])
})
