import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { analyzePhysicalCopper } from "./helpers/physical-copper"

let circuit: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  circuit = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

function part(name: string) {
  return circuit.db.source_component.list().find(component => component.name === name)
}

function pcbPart(name: string) {
  return circuit.db.pcb_component.list().find(component =>
    component.source_component_id === part(name)?.source_component_id)
}

function edgeGap(x: number, y: number) {
  const board = circuit.db.pcb_board.list()[0]!
  return Math.min(board.width! / 2 - Math.abs(x - board.center.x),
    board.height! / 2 - Math.abs(y - board.center.y))
}

test("the L_OUT courtyard is at least 1 mm inside the board outline", () => {
  const courtyard = circuit.db.pcb_courtyard_rect.list().find(rect =>
    rect.pcb_component_id === pcbPart("L_OUT")?.pcb_component_id)!
  expect(edgeGap(courtyard.center.x + courtyard.width / 2,
    courtyard.center.y + courtyard.height / 2)).toBeGreaterThanOrEqual(1)
  expect(circuit.getCircuitJson().filter(element => element.type === "pcb_component_outside_board_error")).toEqual([])
})

test("four M3 standoff holes have 6 mm all-layer clearance areas", () => {
  const holes = circuit.db.pcb_hole.list().filter(hole =>
    hole.hole_shape === "circle" && hole.hole_diameter === 3.2)
  expect(holes).toHaveLength(4)
  const board = circuit.db.pcb_board.list()[0]!
  expect(new Set(holes.map(hole =>
    [hole.x > board.center.x, hole.y > board.center.y].join(","))).size).toBe(4)
  for (const hole of holes) {
    expect(edgeGap(hole.x, hole.y)).toBeGreaterThanOrEqual(3)
    const keepout = circuit.db.pcb_keepout.list().find(region =>
      region.shape === "circle" && region.center.x === hole.x && region.center.y === hole.y)
    expect(keepout).toMatchObject({ shape: "circle", radius: 3 })
    if (keepout) {
      expect([...(keepout.layers ?? [])].sort()).toEqual(["bottom", "inner1", "inner2", "top"])
      expect(keepout.allow_placements).not.toBe(true)
      expect(keepout.allow_traces).not.toBe(true)
    }
  }
})

test("top silkscreen identifies power, probe wiring and safety controls", () => {
  const labels = circuit.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
    .map(label => label.text.replace("−", "-"))
  for (const text of ["TEC+", "TEC-", "HOT", "COLD", "PD 20V", "PROG", "FAN",
    "HOT SURFACES", "DISCONNECT PD BEFORE WIRING"]) {
    expect(labels).toContain(text)
  }
  for (const pin of ["3V3", "DATA", "GND"]) {
    expect(labels.filter(label => label === pin)).toHaveLength(2)
  }
})

test("top silkscreen identifies the STOP control", () => {
  expect(circuit.db.pcb_silkscreen_text.list().some(label => label.layer === "top" && label.text === "STOP")).toBe(true)
})

test("HOT and COLD use distinct connector part numbers and contact counts", () => {
  const hot = part("J_HOT_SENSOR")!, cold = part("J_COLD_SENSOR")!
  expect(hot.manufacturer_part_number).not.toBe(cold.manufacturer_part_number)
  const pinCount = (id: string) => circuit.db.source_port.list().filter(port => port.source_component_id === id).length
  expect(pinCount(hot.source_component_id)).not.toBe(pinCount(cold.source_component_id))
})

test("debug pads are inboard and exposed high-energy pads clear foreign copper", () => {
  const physical = analyzePhysicalCopper(circuit.getCircuitJson())
  const parts = new Map(circuit.db.source_component.list().map(component => [component.source_component_id, component.name]))
  const names = new Map(circuit.db.pcb_component.list().map(component =>
    [component.pcb_component_id, parts.get(component.source_component_id)]))
  const highEnergy = new Set(["TP_RAW_PD", "TP_OUT", "TP_TEC", "TP_ISN", "TP_ISP", "TP_QUAL_PD"])
  const problems: string[] = []
  for (const pad of circuit.db.pcb_smtpad.list()) {
    const name = pad.pcb_component_id && names.get(pad.pcb_component_id)
    if (!name?.startsWith("TP_") || pad.shape !== "circle") continue
    if (edgeGap(pad.x, pad.y) - pad.radius < 1.5) problems.push(`${name}: <1.5 mm from edge`)
    if (highEnergy.has(name) && physical.hasForeignCopperWithin(pad.pcb_smtpad_id, 1)) {
      problems.push(`${name}: <1 mm from foreign copper`)
    }
  }
  expect(problems).toEqual([])
})
