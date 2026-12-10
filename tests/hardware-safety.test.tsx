import { beforeAll, expect, test } from "bun:test"
import { lineAlphabet } from "@tscircuit/alphabet"
import routingData from "../src/board/routing-data.json"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { analyzePhysicalCopper } from "./helpers/physical-copper"
import { findSourcePart } from "./helpers/find-source-part"
import { findPcbPart } from "./helpers/find-pcb-part"
import { boardEdgeGap } from "./helpers/board-edge-gap"
import { boardPinNets } from "./helpers/board-pin-nets"

let circuit: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  circuit = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

test("the L_OUT courtyard is at least 1 mm inside the board outline", () => {
  const courtyard = circuit.db.pcb_courtyard_rect.list().find(rect =>
    rect.pcb_component_id === findPcbPart(circuit, "L_OUT")?.pcb_component_id)!
  expect(boardEdgeGap(circuit, { x: courtyard.center.x + courtyard.width / 2, y: courtyard.center.y + courtyard.height / 2 })).toBeGreaterThanOrEqual(1)
  expect(circuit.db.pcb_component_outside_board_error.list()).toEqual([])
})

test("five M3 standoffs have 7.5 mm all-layer keepouts and 3 mm edge webs", () => {
  const holes = circuit.db.pcb_hole.list().filter(hole =>
    hole.hole_shape === "circle" && hole.hole_diameter === 3.2)
  expect(holes).toHaveLength(5)
  const board = circuit.db.pcb_board.list()[0]!
  expect(new Set(holes.map(hole =>
    [hole.x > board.center.x, hole.y > board.center.y].join(","))).size).toBe(4)
  for (const hole of holes) {
    expect(boardEdgeGap(circuit, hole) - 1.6).toBeGreaterThanOrEqual(3 - 1e-6)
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
  for (const label of ["1 3V3  2 DATA  3 GND", "4 NC", "PWR", "RUN", "RST", "FLT", "SWCLK", "SWDIO", "BOOTSEL", "GND", "5V", "3V3", "SCL", "SDA"]) {
    expect(labels).toContain(label)
  }
})

test("the Gerber prints the complete TEC minus and legible operator legends", async () => {
  const { entries, read } = await productionGerberFixture()
  expect(entries.match(/^drill-L\d+-L\d+\.drl$/gm)).toEqual(["drill-L1-L4.drl"])
  const drill = read("drill-L1-L4.drl")
  let tool = ""
  const lines = drill.split(/\r?\n/)
  const roundHits = lines.flatMap((line, index) => {
    if (/^T\d+$/.test(line)) tool = line
    return /^X.*Y.*$/.test(line) && !lines[index + 1]?.startsWith("G85") ? [`${tool}:${line}`] : []
  })
  expect(roundHits.length).toBeGreaterThan(300)
  expect(new Set(roundHits).size).toBe(roundHits.length)
  expect(drill).toContain("G85")
  const bottom = read("B_SilkScreen.gbr")
  const tvs = findPcbPart(circuit, "D_VBUS_TVS")!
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
  const gerber = read("F_SilkScreen.gbr")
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
}, FIXTURE_RENDER_TIMEOUT)

test("the normally closed STOP and thermal contacts form a series hardware interlock", () => {
  expect(boardPinNets(circuit, "J_STOP.1")).toContain("INTERLOCK_LOOP")
  expect(boardPinNets(circuit, "J_STOP.2")).toEqual(boardPinNets(circuit, "J_THERMO.1"))
  expect(boardPinNets(circuit, "J_STOP.2")).toContain("INTERLOCK_RETURN")
  expect(boardPinNets(circuit, "J_THERMO.2")).toEqual(["INTERLOCK_THERMO_RETURN"])
  expect(boardPinNets(circuit, "R_INTERLOCK_RECEIVE.1")).toEqual(boardPinNets(circuit, "J_THERMO.2"))
  expect(boardPinNets(circuit, "R_INTERLOCK_RECEIVE.2")).toEqual(boardPinNets(circuit, "Q_THERM_SERIES.3"))
  expect(boardPinNets(circuit, "Q_THERM_SERIES.2")).toEqual(boardPinNets(circuit, "Q_LOOP_OK.1"))
  expect(boardPinNets(circuit, "R_THERM_GATE_FILTER.1")).toEqual(boardPinNets(circuit, "U_BOARD_TEMP.3"))
  expect(boardPinNets(circuit, "Q_THERM_SERIES.1")).toEqual(boardPinNets(circuit, "R_THERM_GATE_FILTER.2"))
  expect(boardPinNets(circuit, "C_THERM_GATE.1")).toEqual(boardPinNets(circuit, "Q_THERM_SERIES.1"))
  expect(boardPinNets(circuit, "C_THERM_GATE.2")).toEqual(["GND"])
  expect(boardPinNets(circuit, "Q_LOOP_OK.3")).toEqual(boardPinNets(circuit, "D_INTERLOCK_ISOLATE.3"))
  expect(boardPinNets(circuit, "Q_LOOP_OK.2")).toEqual(["GND"])
  expect(boardPinNets(circuit, "U_MCU.14")).toContain("INTERLOCK_OK")
  expect(boardPinNets(circuit, "R_INTERLOCK_PULLUP.1")).toContain("CTRL_3V3")
  expect(boardPinNets(circuit, "R_INTERLOCK_PULLUP.2")).toEqual(boardPinNets(circuit, "D_INTERLOCK_ISOLATE.2"))
  expect(boardPinNets(circuit, "R_INTERLOCK_SENSE.1")).toEqual(boardPinNets(circuit, "U_MCU.14"))
  expect(boardPinNets(circuit, "R_INTERLOCK_SENSE.2")).toEqual(boardPinNets(circuit, "D_INTERLOCK_ISOLATE.2"))
  expect(boardPinNets(circuit, "R_LOOP_BASE_OFF.1")).toEqual(boardPinNets(circuit, "Q_LOOP_OK.1"))
  expect(boardPinNets(circuit, "R_LOOP_BASE_OFF.2")).toEqual(boardPinNets(circuit, "Q_LOOP_OK.2"))
  expect(boardPinNets(circuit, "Q_INTERLOCK_KILL.3")).toContain("DRIVER_ENABLE")
  expect(boardPinNets(circuit, "Q_INTERLOCK_KILL.2")).toContain("GND")
  expect(findSourcePart(circuit, "SW_STOP")).toBeUndefined()
})

test("the PD input has a series fuse and downstream TVS, and the fan feed has a PTC", () => {
  expect(boardPinNets(circuit, "F_USB.1")).toContain("VBUS_RAW")
  expect(boardPinNets(circuit, "F_USB.2")).toContain("PD_SURGE_IN")
  expect(boardPinNets(circuit, "Q_INPUT.5")).toEqual(boardPinNets(circuit, "U_PD_EFUSE.17"))
  expect(boardPinNets(circuit, "U_AUX.4")).toEqual(boardPinNets(circuit, "U_PD_EFUSE.17"))
  expect(boardPinNets(circuit, "U_PD.18")).toEqual(boardPinNets(circuit, "U_PD_EFUSE.17"))
  expect(boardPinNets(circuit, "D_VBUS_TVS.1")).toEqual(boardPinNets(circuit, "F_USB.2"))
  expect(boardPinNets(circuit, "D_VBUS_TVS.2")).toContain("GND")
  expect(boardPinNets(circuit, "F_FAN.1")).toContain("FAN_12V")
  expect(boardPinNets(circuit, "F_FAN.2")).toEqual(boardPinNets(circuit, "J_FAN.2"))
  expect(boardPinNets(circuit, "J_FAN.2")).not.toContain("FAN_12V")
})

test("female TEC output has the specified polarity and a stitched outer-layer return", () => {
  expect(findSourcePart(circuit, "J_TEC")?.manufacturer_part_number).toBe("XT30UPB-F30.G.Y")
  expect(boardPinNets(circuit, "J_TEC.1")).toContain("TEC_POS")
  expect(boardPinNets(circuit, "J_TEC.2")).toContain("GND")
  const layers = routingData.pours.filter(pour =>
    ["GND_C_TEC_BULK", "GND_TEC_RETURN_BOTTOM"].includes(pour.name) && pour.connectsTo === "net.GND")
    .map(pour => pour.layer).sort()
  expect(layers).toEqual(["bottom", "top"])
  expect(routingData.vias.filter(via => via.net === "GND" &&
    via.x >= 18.2 && via.x <= 25 && via.y >= 24.05 && via.y <= 29.05).length).toBeGreaterThanOrEqual(20)
})

test("COLD is inboard and its keyed header has 2.5 mm pitch", () => {
  const cold = findPcbPart(circuit, "J_COLD_SENSOR")!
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
  const hot = findSourcePart(circuit, "J_HOT_SENSOR")!, cold = findSourcePart(circuit, "J_COLD_SENSOR")!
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
    if (boardEdgeGap(circuit, pad) - pad.radius < 1.5) problems.push(`${name}: <1.5 mm from edge`)
    if (highEnergy.has(name) && physical.hasForeignCopperWithin(pad.pcb_smtpad_id, 1)) {
      problems.push(`${name}: <1 mm from foreign copper`)
    }
  }
  expect(problems).toEqual([])
})
