import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { findSourcePart } from "./helpers/find-source-part"
import { findPcbPart } from "./helpers/find-pcb-part"
import { boardPinNets } from "./helpers/board-pin-nets"
import { bounds } from "./helpers/bounds"
import { box } from "./helpers/box"
import { boxGap } from "./helpers/box-gap"
import { courtyards } from "./helpers/courtyards"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

const connectorBodies = {
  "USB4085-GF-A": [8.94, 9.22], // GCT USB4085 drawing
  "XT30UPB-F30.G.Y": [10.20, 5.20], // Amass XT30UPB-F drawing
  "B3B-PH-K-S(LF)(SN)": [7.90, 4.50], // JST PH top entry
  "B04B-XASK-1(LF)(SN)": [12.5, 6.4], // JST XA top entry
  "470531000": [10.20, 5.97], // Molex 470531000 sales drawing
  "B2B-XH-A(LF)(SN)": [7.40, 5.75], // JST XH top entry
} as const

test("connector courtyards cover the manufacturer body dimensions", () => {
  const defects: string[] = []
  for (const part of board.db.source_component.list().filter(part => part.name?.startsWith("J_"))) {
    const name = part.name!
    const body = connectorBodies[part.manufacturer_part_number as keyof typeof connectorBodies]
    const placed = findPcbPart(board, name)!
    const courtyard = courtyards(board).find(item => item.owner === placed.pcb_component_id)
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
  const all = courtyards(board)
  const components = board.db.pcb_component.list()
  const names = new Map(board.db.source_component.list().map(part => [part.source_component_id, part.name]))
  for (const name of ["J_STOP", "J_THERMO"]) {
    const header = findPcbPart(board, name)!
    const holes = board.db.pcb_plated_hole.list().filter(hole => hole.pcb_component_id === header.pcb_component_id)
    expect(holes).toHaveLength(2)
    const pin1 = holes.find(hole => hole.port_hints?.some(hint => hint === "pin1" || hint === "1"))!
    const pin2 = holes.find(hole => hole.port_hints?.some(hint => hint === "pin2" || hint === "2"))!
    const dx = (pin1.x - pin2.x) / 2.5, dy = (pin1.y - pin2.y) / 2.5
    const center = { x: (pin1.x + pin2.x) / 2 - 0.525 * dy, y: (pin1.y + pin2.y) / 2 + 0.525 * dx }
    const body = box(center, { width: 7.4 * Math.abs(dx) + 5.75 * Math.abs(dy), height: 7.4 * Math.abs(dy) + 5.75 * Math.abs(dx) })
    for (const item of all) {
      const placed = components.find(part => part.pcb_component_id === item.owner)
      if (!placed || placed.layer !== "top" || placed.pcb_component_id === header.pcb_component_id) continue
      const clearance = boxGap(body, item.envelope)
      if (clearance < 1 - 1e-6) defects.push(`${name} to ${names.get(placed.source_component_id)}: ${clearance.toFixed(2)} mm`)
    }
  }
  expect(defects).toEqual([])
})

test("tach and HOT protection parts have at least 0.1 mm of courtyard clearance", () => {
  const byOwner = new Map(courtyards(board).map(item => [item.owner, item.envelope]))
  for (const [first, second] of [
    ["J_FAN", "D_FAN_TACH_ESD"],
    ["J_HOT_SENSOR", "U_HOT_ESD"],
    ["U_HOT_ESD", "R_HOT_LIMIT"],
    ["R_EN_REF_TOP", "R_EN_REF_BOTTOM"],
  ]) {
    expect(boxGap(byOwner.get(findPcbPart(board, first!)!.pcb_component_id)!,
      byOwner.get(findPcbPart(board, second!)!.pcb_component_id)!)).toBeGreaterThanOrEqual(0.1)
  }
})

test("the enclosure BOM puts one DC-rated STOP pole in TEC+ and the other in the interlock", async () => {
  const enclosure = await Bun.file(new URL("../docs/enclosure.md", import.meta.url)).text()
  const stop = enclosure.split("\n").find(line => line.includes("Albright ED125A-27 latching"))
  expect(stop).toMatch(/2-pole NC STOP.*125 A.*48 V DC.*15 A at 24 V DC/)
  expect(enclosure).toContain("J_TEC pin 1 (TEC+) ── STOP pole A (main NC) ── HKW9700 NC ── Y2F ── TEC+")
  expect(enclosure).toContain("J_STOP pins 1–2 ── STOP pole B (auxiliary NC)")
  expect(enclosure).toMatch(/HKW9700 NC.*70 °C.*8 A at 24 V DC/)
})

test("GP13 reads the converter EN through the 3.3 V threshold buffer", () => {
  expect(boardPinNets(board, "U_DRIVER.1")).toEqual(["DRIVER_ENABLE"])
  expect(boardPinNets(board, "R_EN_SENSE.1")).toEqual(["DRIVER_ENABLE"])
  expect(boardPinNets(board, "R_EN_SENSE.2")).toEqual(["DRIVER_EN_SAMPLE"])
  expect(findSourcePart(board, "U_EN_SENSE")!.manufacturer_part_number).toBe("TLV3012BIDBVR")
  expect([1, 2, 3, 4, 5, 6].map(pin => boardPinNets(board, `U_EN_SENSE.${pin}`))).toEqual([
    ["DRIVER_EN_SENSE"], ["GND"], ["DRIVER_EN_SAMPLE"], ["DRIVER_EN_THRESHOLD"], ["DRIVER_EN_REF"], ["CTRL_3V3"],
  ])
  expect(boardPinNets(board, "R_EN_REF_TOP.1")).toEqual(["DRIVER_EN_REF"])
  expect(boardPinNets(board, "R_EN_REF_TOP.2")).toEqual(["DRIVER_EN_THRESHOLD"])
  expect(boardPinNets(board, "R_EN_REF_BOTTOM.1")).toEqual(["DRIVER_EN_THRESHOLD"])
  expect(boardPinNets(board, "R_EN_REF_BOTTOM.2")).toEqual(["GND"])
  expect(findSourcePart(board, "R_EN_REF_TOP")!).toMatchObject({ resistance: 100_000 })
  expect(findSourcePart(board, "R_EN_REF_BOTTOM")!).toMatchObject({ resistance: 240_000 })
  expect(boardPinNets(board, "U_MCU.16")).toEqual(["DRIVER_EN_SENSE"])
})

test("the PD surge shunt is ahead of the eFuse that protects the 30 V loads", () => {
  // SMBJ22A reaches 35.5 V at 16.9 A. TPS26630 takes up to 60 V in normal
  // operation. Its OVP reference ranges from 1.176 V to 1.224 V.
  expect(findSourcePart(board, "D_VBUS_TVS")!.manufacturer_part_number).toBe("SMBJ22A")
  expect(findSourcePart(board, "U_PD_EFUSE")!.manufacturer_part_number).toBe("TPS26630RGER")
  expect(boardPinNets(board, "D_VBUS_TVS.1")).toEqual(boardPinNets(board, "U_PD_EFUSE.1"))
  expect(boardPinNets(board, "U_PD.18")).toEqual(boardPinNets(board, "U_PD_EFUSE.17"))
  expect(boardPinNets(board, "U_PD.18")).not.toEqual(boardPinNets(board, "D_VBUS_TVS.1"))

  const high = 182_000, low = 10_000
  expect(findSourcePart(board, "R_PD_OVP_HIGH")!).toMatchObject({ resistance: high })
  expect(findSourcePart(board, "R_PD_OVP_LOW")!).toMatchObject({ resistance: low })
  expect(1.176 * (1 + high * 0.99 / (low * 1.01))).toBeGreaterThan(21)
  expect(1.224 * (1 + high * 1.01 / (low * 0.99))).toBeLessThan(30)
})

test("production placements orient pin 1 over the Gerber copper land", async () => {
  const { read } = await productionGerberFixture()
  function flashes(layer: string) {
    return [...read(layer).matchAll(/^X(-?\d+)Y(-?\d+)D03\*$/gm)]
      .map(([, x, y]) => ({ x: Number(x) / 1e6, y: Number(y) / 1e6 }))
  }
  const copper = { top: flashes("F_Cu.gbr"), bottom: flashes("B_Cu.gbr") }
  const bottomRegions = [...read("B_Cu.gbr").matchAll(/G36\*([\s\S]*?)G37\*/g)].map(([, region]) =>
    bounds([...region!.matchAll(/X(-?\d+)Y(-?\d+)D0[12]\*/g)]
      .map(([, x, y]) => ({ x: Number(x) / 1e6, y: Number(y) / 1e6 }))))
  const rows = new Map(read("pick_and_place.csv").trim().split(/\r?\n/).slice(1).map(row => {
    const [name, x, y, layer, rotation] = row.split(",")
    return [name!, { x: Number(x), y: Number(y), layer: layer as keyof typeof copper, angle: Number(rotation) }]
  }))
  // JLC zero-rotation offsets from the package origin, expressed in the
  // Gerber board view for the specified assembly side. From the catalog
  // patterns for the parts named below. The eFuse pin 1 is a polygon.
  const pin1Offsets = {
    Q_INTERLOCK_KILL: [1.01, 0.95],
    Q_MCU_RELEASE: [1, 0.95],
    J_STOP: [1.25, 0],
    J_THERMO: [1.25, 0],
    F_USB: [-2.33, 0],
    F_FAN: [-1.8534, 0],
    R_INTERLOCK_BIAS: [-0.7534, 0],
    L_FAN: [-3, 0],
    R_PROGRAM_OVLO_TOP: [0.753364, 0],
    U_PROGRAM_OVP: [0.9149969, 0.8999982],
    U_EN_SENSE: [-0.94996, -1.145032],
  }
  for (const [name, [dx, dy]] of Object.entries(pin1Offsets)) {
    const row = rows.get(name)!
    const placed = findPcbPart(board, name)!
    expect(placed.layer).toBe(row.layer)
    const pin1 = [...board.db.pcb_smtpad.list(), ...board.db.pcb_plated_hole.list()]
      .find(pad => pad.pcb_component_id === placed.pcb_component_id &&
        pad.port_hints?.some(hint => hint === "pin1" || hint === "1"))!
    const angle = row.angle * Math.PI / 180
    const x = row.x + dx * Math.cos(angle) - dy * Math.sin(angle)
    const y = row.y + dx * Math.sin(angle) + dy * Math.cos(angle)
    if ("x" in pin1) {
      expect(Math.hypot(x - pin1.x, y - pin1.y), name).toBeLessThan(0.002)
      expect(copper[row.layer].some(pad => Math.hypot(pad.x - pin1.x, pad.y - pin1.y) < 0.002), name).toBe(true)
    } else {
      expect(row.layer).toBe("bottom")
      const land = bounds(pin1.points)
      expect(Math.hypot(x - (land.minX + land.maxX) / 2, y - (land.minY + land.maxY) / 2), name).toBeLessThan(0.002)
      expect(bottomRegions.some(region => Math.max(
        Math.abs(region.minX - land.minX), Math.abs(region.maxX - land.maxX),
        Math.abs(region.minY - land.minY), Math.abs(region.maxY - land.maxY),
      ) < 0.002), name).toBe(true)
    }
  }
}, FIXTURE_RENDER_TIMEOUT)

test("probe pinout is local to the probes and RUN is reserved for the status LED", () => {
  const labels = board.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
  const pinouts = labels.filter(label => label.text.replace(/\s|=/g, "") === "13V32DATA3GND")
  const defects = ["J_HOT_SENSOR", "J_COLD_SENSOR"].filter(name => {
    const position = findPcbPart(board, name)!.center
    return !pinouts.some(label => Math.hypot(position.x - label.anchor_position.x, position.y - label.anchor_position.y) <= 14)
  })
  expect({
    missingLocalProbePinout: defects,
    duplicateRun: labels.filter(label => label.text === "RUN").length - 1,
  }).toEqual({ missingLocalProbePinout: [], duplicateRun: 0 })
})
