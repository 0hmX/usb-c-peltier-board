import { beforeAll, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { boardFixture, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { sourceConnectivity } from "./helpers/physical-copper"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

type Point = { x: number, y: number }
type Box = { minX: number, maxX: number, minY: number, maxY: number }

const bounds = (points: Point[]): Box => ({
  minX: Math.min(...points.map(point => point.x)),
  maxX: Math.max(...points.map(point => point.x)),
  minY: Math.min(...points.map(point => point.y)),
  maxY: Math.max(...points.map(point => point.y)),
})
const box = (center: Point, width: number, height: number): Box => ({
  minX: center.x - width / 2, maxX: center.x + width / 2,
  minY: center.y - height / 2, maxY: center.y + height / 2,
})
const gap = (a: Box, b: Box) => Math.hypot(
  Math.max(0, a.minX - b.maxX, b.minX - a.maxX),
  Math.max(0, a.minY - b.maxY, b.minY - a.maxY),
)
function sourcePart(name: string) {
  return board.db.source_component.list().find(part => part.name === name)!
}
function placement(name: string) {
  return board.db.pcb_component.list().find(part =>
    part.source_component_id === sourcePart(name).source_component_id)!
}
function courtyards() {
  return [
    ...board.db.pcb_courtyard_rect.list().map(rect => ({
      owner: rect.pcb_component_id, envelope: box(rect.center, rect.width, rect.height),
    })),
    ...board.db.pcb_courtyard_outline.list().map(outline => ({
      owner: outline.pcb_component_id, envelope: bounds(outline.outline),
    })),
  ]
}

// Dimensions in the manufacturer drawing, ordered along and across the pin row,
// except USB where the drawing specifies width and shell length.
const connectorBodies = {
  "USB4085-GF-A": [8.94, 9.22], // GCT USB4085 drawing
  "XT30UPB-F30.G.Y": [10.20, 5.20], // Amass XT30UPB-F drawing
  "B3B-PH-K-S(LF)(SN)": [7.90, 4.50], // JST PH top entry
  "B4B-ZR(LF)(SN)": [7.50, 3.50], // JST ZH top entry
  "470531000": [10.20, 5.97], // Molex 470531000 sales drawing
  "B2B-XH-A(LF)(SN)": [7.40, 5.75], // JST XH top entry
} as const

test("connector courtyards cover the manufacturer body dimensions", () => {
  const defects: string[] = []
  for (const part of board.db.source_component.list().filter(part => part.name?.startsWith("J_"))) {
    const name = part.name!
    const body = connectorBodies[part.manufacturer_part_number as keyof typeof connectorBodies]
    const placed = placement(name)
    const courtyard = courtyards().find(item => item.owner === placed.pcb_component_id)
    if (!body || !courtyard) {
      defects.push(`${name}: missing body data or courtyard`)
      continue
    }
    const { minX, maxX, minY, maxY } = courtyard.envelope
    const width = maxX - minX, height = maxY - minY
    const [bodyWidth, bodyHeight] = Math.round((placed.rotation ?? 0) / 90) % 2 ? [body[1], body[0]] : body
    if (width + 0.01 < bodyWidth || height + 0.01 < bodyHeight) {
      defects.push(`${name}: ${width.toFixed(2)} × ${height.toFixed(2)} mm courtyard for ${bodyWidth} × ${bodyHeight} mm body`)
    }
  }
  expect(defects).toEqual([])
})

test("the actual XH body and mating area clear adjacent top-side parts by 1 mm", () => {
  const defects: string[] = []
  const all = courtyards()
  const components = board.db.pcb_component.list()
  const names = new Map(board.db.source_component.list().map(part => [part.source_component_id, part.name]))
  for (const name of ["J_STOP", "J_THERMO"]) {
    const header = placement(name)
    const holes = board.db.pcb_plated_hole.list().filter(hole => hole.pcb_component_id === header.pcb_component_id)
    expect(holes).toHaveLength(2)
    const pin1 = holes.find(hole => hole.port_hints?.some(hint => hint === "pin1" || hint === "1"))!
    const pin2 = holes.find(hole => hole.port_hints?.some(hint => hint === "pin2" || hint === "2"))!
    const dx = (pin1.x - pin2.x) / 2.5, dy = (pin1.y - pin2.y) / 2.5
    const center = { x: (pin1.x + pin2.x) / 2 - 0.525 * dy, y: (pin1.y + pin2.y) / 2 + 0.525 * dx }
    const body = box(center, 7.4 * Math.abs(dx) + 5.75 * Math.abs(dy), 7.4 * Math.abs(dy) + 5.75 * Math.abs(dx))
    for (const item of all) {
      const placed = components.find(part => part.pcb_component_id === item.owner)
      if (!placed || placed.layer !== "top" || placed.pcb_component_id === header.pcb_component_id) continue
      const clearance = gap(body, item.envelope)
      if (clearance < 1 - 1e-6) defects.push(`${name} to ${names.get(placed.source_component_id)}: ${clearance.toFixed(2)} mm`)
    }
  }
  expect(defects).toEqual([])
})

function pinNets(pin: string) {
  return sourceConnectivity(board.getCircuitJson()).groups.find(group => group.ports.includes(pin))?.nets ?? []
}

test("TEC output is separated from the converter sense node by a series disconnect", () => {
  expect(pinNets("J_TEC.1")).toContain("TEC_POS")
  expect(pinNets("R_SENSE.2")).not.toContain("TEC_POS")
})

test("GP12 and GP13 connect to the TEC cutoff and converter EN readbacks", () => {
  expect([pinNets("U_MCU.15"), pinNets("U_MCU.16")]).toEqual([["TEC_PATH_SENSE"], ["DRIVER_EN_SENSE"]])
})

test("the input TVS pulse clamp is below the 30 V PD controller and FET absolute maximum", () => {
  // Littelfuse SMBJ22A has a 35.5 V maximum clamp at its rated 16.9 A, 10/1000 µs pulse.
  const part = sourcePart("D_VBUS_TVS").manufacturer_part_number
  const clampVolts = { SMBJ22A: 35.5 }[part as "SMBJ22A"]
  expect(clampVolts).toBeLessThan(30)
})

test("fixture and TSX Gerber exports agree on interlock placement rotation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "peltier-rotation-"))
  try {
    const fixture = join(dir, "fixture.circuit.json")
    await Bun.write(fixture, JSON.stringify(board.getCircuitJson()))
    function exportRotations(input: string, filename: string) {
      const archive = join(dir, filename)
      const exported = Bun.spawnSync(["bun", "run", "scripts/export-fabrication.ts", input, archive])
      if (exported.exitCode !== 0) throw new Error(exported.stderr.toString() || exported.stdout.toString())
      const csv = Bun.spawnSync(["unzip", "-p", archive, "pick_and_place.csv"])
      if (csv.exitCode !== 0) throw new Error(csv.stderr.toString())
      return Object.fromEntries(csv.stdout.toString().trim().split(/\r?\n/).slice(1).map(row => {
        const [name, , , , rotation] = row.split(",")
        return [name!, Number(rotation)]
      }))
    }
    const fromJson = exportRotations(fixture, "fixture.zip")
    const fromTsx = exportRotations("index.circuit.tsx", "tsx.zip")
    const mismatches = ["Q_INTERLOCK_KILL", "Q_MCU_RELEASE", "J_STOP", "J_THERMO", "F_USB", "F_FAN", "R_INTERLOCK_BIAS"]
      .flatMap(name => fromJson[name] === fromTsx[name] ? [] : [`${name}: ${fromJson[name]}° JSON vs ${fromTsx[name]}° TSX`])
    expect(mismatches).toEqual([])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, FIXTURE_RENDER_TIMEOUT)

test("probe pinout is local to the probes and RUN is reserved for the status LED", () => {
  const labels = board.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
  const pinouts = labels.filter(label => label.text.replace(/\s|=/g, "") === "13V32DATA3GND")
  const defects = ["J_HOT_SENSOR", "J_COLD_SENSOR"].filter(name => {
    const position = placement(name).center
    return !pinouts.some(label => Math.hypot(position.x - label.anchor_position.x, position.y - label.anchor_position.y) <= 14)
  })
  expect({
    missingLocalProbePinout: defects,
    duplicateRun: labels.filter(label => label.text === "RUN").length - 1,
  }).toEqual({ missingLocalProbePinout: [], duplicateRun: 0 })
})
