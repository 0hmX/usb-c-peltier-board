import { beforeAll, expect, test } from "bun:test"
import { lineAlphabet } from "@tscircuit/alphabet"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import routingData from "../src/board/routing-data.json"
import { boardFixture, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { analyzePhysicalCopper, sourceConnectivity } from "./helpers/physical-copper"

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

function pinNets(pin: string) {
  return sourceConnectivity(circuit.getCircuitJson()).groups
    .find(group => group.ports.includes(pin))?.nets ?? []
}

test("the L_OUT courtyard is at least 1 mm inside the board outline", () => {
  const courtyard = circuit.db.pcb_courtyard_rect.list().find(rect =>
    rect.pcb_component_id === pcbPart("L_OUT")?.pcb_component_id)!
  expect(edgeGap(courtyard.center.x + courtyard.width / 2,
    courtyard.center.y + courtyard.height / 2)).toBeGreaterThanOrEqual(1)
  expect(circuit.getCircuitJson().filter(element => element.type === "pcb_component_outside_board_error")).toEqual([])
})

test("five M3 standoffs have 7.5 mm all-layer keepouts and 3 mm edge webs", () => {
  const holes = circuit.db.pcb_hole.list().filter(hole =>
    hole.hole_shape === "circle" && hole.hole_diameter === 3.2)
  expect(holes).toHaveLength(5)
  const board = circuit.db.pcb_board.list()[0]!
  expect(new Set(holes.map(hole =>
    [hole.x > board.center.x, hole.y > board.center.y].join(","))).size).toBe(4)
  for (const hole of holes) {
    expect(edgeGap(hole.x, hole.y) - 1.6).toBeGreaterThanOrEqual(3 - 1e-6)
    const keepout = circuit.db.pcb_keepout.list().find(region =>
      region.shape === "circle" && region.center.x === hole.x && region.center.y === hole.y)
    expect(keepout).toMatchObject({ shape: "circle", radius: 3.75 })
    if (keepout) {
      expect([...(keepout.layers ?? [])].sort()).toEqual(["bottom", "inner1", "inner2", "top"])
      expect(keepout.allow_placements).not.toBe(true)
      expect(keepout.allow_traces).not.toBe(true)
    }
  }
})

test("top silkscreen identifies power, probe wiring and safety controls", () => {
  const labels = circuit.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
    .map(label => label.text)
  for (const text of ["TEC+", "TEC-", "HOT", "COLD", "PD 20V", "PROG", "FAN", "1", "STOP", "THERMO",
    "HOT SURFACES", "DISCONNECT USB BEFORE WIRING"]) {
    expect(labels).toContain(text)
  }
  for (const label of ["1 3V3  2 DATA  3 GND", "4 NC", "PWR", "RUN", "RST", "FLT", "SWCLK", "SWDIO", "BOOTSEL", "GND", "5V", "3V3", "EN", "SCL", "SDA"]) {
    expect(labels).toContain(label)
  }
})

test("the Gerber prints the complete TEC minus and legible operator legends", async () => {
  const dir = await mkdtemp(join(tmpdir(), "peltier-gerbers-"))
  try {
    const output = join(dir, "fab.zip")
    const exported = Bun.spawnSync(["bun", "run", "scripts/export-fabrication.ts", output])
    if (exported.exitCode !== 0) throw new Error(exported.stderr.toString())
    const entries = Bun.spawnSync(["unzip", "-Z1", output])
    expect(entries.exitCode).toBe(0)
    expect(entries.stdout.toString().match(/^drill-L\d+-L\d+\.drl$/gm)).toEqual(["drill-L1-L4.drl"])
    const drill = Bun.spawnSync(["unzip", "-p", output, "drill-L1-L4.drl"]).stdout.toString()
    let tool = ""
    const lines = drill.split(/\r?\n/)
    const roundHits = lines.flatMap((line, index) => {
      if (/^T\d+$/.test(line)) tool = line
      return /^X.*Y.*$/.test(line) && !lines[index + 1]?.startsWith("G85") ? [`${tool}:${line}`] : []
    })
    expect(roundHits.length).toBeGreaterThan(300)
    expect(new Set(roundHits).size).toBe(roundHits.length)
    expect(drill).toContain("G85")
    const bottom = Bun.spawnSync(["unzip", "-p", output, "B_SilkScreen.gbr"]).stdout.toString()
    const tvs = pcbPart("D_VBUS_TVS")!
    const cathodeBar = circuit.db.pcb_silkscreen_path.list().find(path =>
      path.layer === "bottom" && path.stroke_width === 0.32 &&
      path.route.every(point => Math.abs(point.x - tvs.center.x) < 2 &&
        point.y > tvs.center.y - 3.8 && point.y < tvs.center.y - 3.2))
    expect(cathodeBar?.route).toHaveLength(2)
    for (const point of cathodeBar!.route) {
      const [x, y] = [point.x, point.y].map(value =>
        `${value < 0 ? "-" : "0"}${Math.round(Math.abs(value) * 1e6).toString().padStart(8, "0")}`)
      expect(bottom).toContain(`X${x}Y${y}D0`)
    }
    const extracted = Bun.spawnSync(["unzip", "-p", output, "F_SilkScreen.gbr"])
    if (extracted.exitCode !== 0) throw new Error(extracted.stderr.toString())
    const gerber = extracted.stdout.toString()
    expect(gerber).toContain("%FSLAX46Y46*%")
    expect(gerber).toContain("%MOMM*%")
    const widths = new Map([...gerber.matchAll(/%ADD(\d+)C,([\d.]+)\*%/g)]
      .map(([, aperture, diameter]) => [aperture, Number(diameter)]))
    const labels = circuit.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
    // The exporter writes the vector text last, selecting an aperture for each label.
    const blocks = gerber.split(/^D(\d+)\*$/m).slice(-2 * labels.length)
    const defects: string[] = []
    for (const [index, label] of labels.entries()) {
      const aperture = widths.get(blocks[2 * index])
      const strokes = [...blocks[2 * index + 1]!.matchAll(/X(-?\d+)Y(-?\d+)D0([12])\*/g)]
      const expected = [...label.text.replace("−", "-")].reduce((count, character) =>
        count + (lineAlphabet[character as keyof typeof lineAlphabet]?.length ?? 0), 0)
      if (strokes.filter(stroke => stroke[3] === "1").length !== expected) {
        defects.push(`${label.text}: missing glyph strokes`)
      }
      if (aperture === undefined || aperture < 0.153) defects.push(`${label.text}: stroke <0.153 mm`)
      const radians = (label.ccw_rotation ?? 0) * Math.PI / 180
      const heightAxis = strokes.map(([, x, y]) =>
        (-Number(x) * Math.sin(radians) + Number(y) * Math.cos(radians)) / 1e6)
      if (!heightAxis.length || Math.max(...heightAxis) - Math.min(...heightAxis) < 1) {
        defects.push(`${label.text}: cap height <1.0 mm`)
      }
    }
    expect(defects).toEqual([])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, FIXTURE_RENDER_TIMEOUT)

test("the normally closed STOP and thermal contacts form a series hardware interlock", () => {
  expect(pinNets("J_STOP.1")).toContain("INTERLOCK_LOOP")
  expect(pinNets("J_STOP.2")).toEqual(pinNets("J_THERMO.1"))
  expect(pinNets("J_STOP.2")).toContain("INTERLOCK_RETURN")
  expect(pinNets("J_THERMO.2")).toEqual(["INTERLOCK_THERMO_RETURN"])
  expect(pinNets("R_INTERLOCK_RECEIVE.1")).toEqual(pinNets("J_THERMO.2"))
  expect(pinNets("R_INTERLOCK_RECEIVE.2")).toEqual(pinNets("Q_THERM_SERIES.3"))
  expect(pinNets("Q_THERM_SERIES.2")).toEqual(pinNets("Q_LOOP_OK.1"))
  expect(pinNets("Q_THERM_SERIES.1")).toEqual(pinNets("U_BOARD_TEMP.3"))
  expect(pinNets("Q_LOOP_OK.3")).toEqual(pinNets("D_INTERLOCK_ISOLATE.3"))
  expect(pinNets("Q_LOOP_OK.2")).toEqual(["GND"])
  expect(pinNets("U_MCU.14")).toContain("INTERLOCK_OK")
  expect(pinNets("R_INTERLOCK_PULLUP.1")).toContain("CTRL_3V3")
  expect(pinNets("R_INTERLOCK_PULLUP.2")).toEqual(pinNets("U_MCU.14"))
  expect(pinNets("Q_INTERLOCK_KILL.3")).toContain("DRIVER_ENABLE")
  expect(pinNets("Q_INTERLOCK_KILL.2")).toContain("GND")
  expect(part("SW_STOP")).toBeUndefined()
})

test("the PD input has a series fuse and downstream TVS, and the fan feed has a PTC", () => {
  expect(pinNets("F_USB.1")).toContain("VBUS_RAW")
  expect(pinNets("F_USB.2")).toContain("PD_SURGE_IN")
  expect(pinNets("Q_INPUT.5")).toEqual(pinNets("U_PD_EFUSE.17"))
  expect(pinNets("U_AUX.4")).toEqual(pinNets("U_PD_EFUSE.17"))
  expect(pinNets("U_PD.18")).toEqual(pinNets("U_PD_EFUSE.17"))
  expect(pinNets("D_VBUS_TVS.1")).toEqual(pinNets("F_USB.2"))
  expect(pinNets("D_VBUS_TVS.2")).toContain("GND")
  expect(pinNets("F_FAN.1")).toContain("FAN_12V")
  expect(pinNets("F_FAN.2")).toEqual(pinNets("J_FAN.2"))
  expect(pinNets("J_FAN.2")).not.toContain("FAN_12V")
})

test("female TEC output has the specified polarity and a stitched outer-layer return", () => {
  expect(part("J_TEC")?.manufacturer_part_number).toBe("XT30UPB-F30.G.Y")
  expect(pinNets("J_TEC.1")).toContain("TEC_POS")
  expect(pinNets("J_TEC.2")).toContain("GND")
  const layers = routingData.pours.filter(pour =>
    ["GND_C_TEC_BULK", "GND_TEC_RETURN_BOTTOM"].includes(pour.name) && pour.connectsTo === "net.GND")
    .map(pour => pour.layer).sort()
  expect(layers).toEqual(["bottom", "top"])
  expect(routingData.vias.filter(via => via.net === "GND" &&
    via.x >= 18.2 && via.x <= 25 && via.y >= 24.05 && via.y <= 29.05).length).toBeGreaterThanOrEqual(20)
})

test("COLD is inboard and its keyed header has 2.5 mm pitch", () => {
  const cold = pcbPart("J_COLD_SENSOR")!
  const board = circuit.db.pcb_board.list()[0]!
  const right = board.center.x + board.width! / 2
  const courtyard = circuit.db.pcb_courtyard_outline.list().find(outline => outline.pcb_component_id === cold.pcb_component_id)!
  const pads = circuit.db.pcb_plated_hole.list().filter(pad => pad.pcb_component_id === cold.pcb_component_id)
    .sort((a, b) => a.y - b.y)
  expect(pads).toHaveLength(4)
  expect(pads[1]!.y - pads[0]!.y).toBeCloseTo(2.5)
  expect(right - Math.max(...courtyard.outline.map(point => point.x))).toBeGreaterThanOrEqual(1)
})

test("HOT and COLD data copper has at least 1 mm of right-edge clearance", () => {
  const board = circuit.db.pcb_board.list()[0]!
  const right = board.center.x + board.width! / 2
  for (const net of ["HOT_DATA_MCU", "COLD_DATA_MCU"]) {
    const routes = routingData.routes.filter(route => route.net === net)
    expect(routes.length).toBeGreaterThan(0)
    const traceEdges = routes.flatMap(({ route }) => route
      .filter(point => point.route_type === "wire")
      .map(point => point.x + point.width! / 2))
    const viaEdges = routingData.vias.filter(via => via.net === net)
      .map(via => via.x + via.outerDiameter / 2)
    expect(right - Math.max(...traceEdges, ...viaEdges)).toBeGreaterThanOrEqual(1)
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
