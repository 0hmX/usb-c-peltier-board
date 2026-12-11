import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { readGerber, strokeToOpening } from "./helpers/gerber-legend"
import { analyzePhysicalCopper, sourceConnectivity } from "./helpers/physical-copper"
import { pinGroupNets } from "./helpers/pin-group-nets"

let board: Awaited<ReturnType<typeof boardFixture>>
let copper: ReturnType<typeof analyzePhysicalCopper>
let nets: ReturnType<typeof sourceConnectivity>["groups"]
beforeAll(async () => {
  board = await boardFixture()
  const json = board.getCircuitJson()
  copper = analyzePhysicalCopper(json)
  nets = sourceConnectivity(json).groups
}, FIXTURE_RENDER_TIMEOUT)

test("PD input passes the initial 5 V contract and disconnects on overvoltage", () => {
  // TPS2663 §6.5. Grounded UVLO selects the internal 15.1–15.9 V range.
  // Including comparator tolerance, 1% resistors and ±150 nA pin leakage.
  const resistor = (name: string) => {
    const part = board.db.source_component.list().find(part => part.name === name)
    if (part?.ftype !== "simple_resistor") throw new Error(`Missing divider resistor ${name}`)
    return part.resistance
  }
  const limits = (high: number, low: number) => [
    1.176 * (1 + high * 0.99 / (low * 1.01)) - 150e-9 * high * 0.99,
    1.224 * (1 + high * 1.01 / (low * 0.99)) + 150e-9 * high * 1.01,
  ]
  const input = ["PD_SURGE_IN"], output = ["VBUS_FUSED"]
  expect(pinGroupNets(nets, "U_PD_EFUSE.6"), "UVLO must use its external divider").toEqual(["PD_UVLO_SET"])
  expect(pinGroupNets(nets, "U_PD_EFUSE.5")).toEqual(input)
  expect(pinGroupNets(nets, "U_PD_EFUSE.17")).toEqual(output)
  expect(pinGroupNets(nets, "U_PD.1")).toEqual(output)
  for (const threshold of ["UVLO", "OVP"]) {
    const high = `R_PD_${threshold}_HIGH`, low = `R_PD_${threshold}_LOW`, set = [`PD_${threshold}_SET`]
    expect(pinGroupNets(nets, `${high}.1`)).toEqual(input)
    expect(pinGroupNets(nets, `${high}.2`)).toEqual(set)
    expect(pinGroupNets(nets, `${low}.1`)).toEqual(set)
    expect(pinGroupNets(nets, `${low}.2`)).toEqual(["GND"])
    const upper = resistor(high), lower = resistor(low)
    const [minimum, maximum] = limits(upper, lower)
    if (threshold === "UVLO") {
      expect(1.2 * (1 + upper / lower)).toBeWithin(4.1, 4.3)
      // Check the divider at the eFuse's 60 V operating input limit.
      expect(60 * lower * 1.01 / (upper * 0.99 + lower * 1.01)).toBeLessThan(60)
    }
    expect(minimum!).toBeGreaterThan(threshold === "UVLO" ? 3.9 : 21)
    expect(maximum!).toBeLessThan(threshold === "UVLO" ? 4.5 : 25)
  }
  expect(pinGroupNets(nets, "U_PD_EFUSE.7")).toEqual(["PD_OVP_SET"])
})

test("PROGRAM OVLO passes USB power and trips by the power mux operating limit", () => {
  const part = (name: string) => board.db.source_component.list().find(candidate => candidate.name === name)
  const upper = 34_800
  const lower = 10_000
  expect(part("R_PROGRAM_OVLO_TOP")).toMatchObject({ resistance: upper, manufacturer_part_number: "TD03G3482BT" })
  expect(part("R_PROGRAM_OVLO_BOTTOM")).toMatchObject({ resistance: lower, manufacturer_part_number: "RT0603BRD0710KL" })
  expect(part("R_PROGRAM_OVP_EN")).toMatchObject({ resistance: 360_000 })
  // Include 0.1% initial tolerance, 25 ppm/°C drift from 25 °C over the
  // 0–50 °C screening range, and 100 nA of OVLO pin leakage (§6.5).
  const tolerance = 0.001 + 25e-6 * 25
  const high = upper * (1 + tolerance)
  const low = upper * (1 - tolerance)
  const lowTrip = 1.183 * (1 + low / (lower * (1 + tolerance))) - high * 100e-9
  const highTrip = 1.223 * (1 + high / (lower * (1 - tolerance))) + high * 100e-9
  expect(lowTrip).toBeGreaterThan(5.25)
  // TPS2116 §6.3 sets 5.5 V as the maximum recommended VIN.
  expect(highTrip).toBeLessThanOrEqual(5.5)
})

test("bottom PD input and eFuse output copper maintain 0.5 mm separation", () => {
  expect(copper.gapBetweenNets({ a: "VBUS_RAW", b: "VBUS_FUSED", layer: "bottom" })).toBeGreaterThanOrEqual(0.5)
})

test("the auxiliary supply's inner-layer feed is at least 0.6 mm wide", () => {
  const vbus = board.db.source_net.list().find(net => net.name === "VBUS_FUSED")
  expect(vbus).toBeDefined()
  const ids = new Set(board.db.source_trace.list()
    .filter(trace => trace.connected_source_net_ids.includes(vbus!.source_net_id))
    .map(trace => trace.source_trace_id))
  const feedWidths = board.db.pcb_trace.list()
    .filter(trace => trace.source_trace_id && ids.has(trace.source_trace_id))
    .flatMap(trace => trace.route)
    .filter(point => point.route_type === "wire")
    .filter(point => point.layer === "inner2")
    .map(point => point.width)
  expect(feedWidths.length).toBeGreaterThan(1)
  expect(Math.min(...feedWidths)).toBeGreaterThanOrEqual(0.6)
})

test("the programming USB reference layer has one continuous ground region", () => {
  const ground = board.db.source_net.list().find(net => net.name === "GND")
  expect(ground).toBeDefined()
  expect(board.db.pcb_copper_pour.list().filter(pour =>
    pour.layer === "inner2" && pour.source_net_id === ground!.source_net_id)).toHaveLength(1)
})

test("bottom SMD lands clear plated through-hole lands by 1 mm", () => {
  expect(copper.bottomSmdToPthGaps(1)).toEqual([])
})

for (const side of ["F", "B"]) {
  test(`${side} silkscreen clears solder mask by 0.15 mm and the board edge by 0.4 mm`, async () => {
    const { read } = await productionGerberFixture()
    const { strokes } = readGerber(read(`${side}_SilkScreen.gbr`))
    const { openings } = readGerber(read(`${side}_Mask.gbr`))
    expect(strokes.length).toBeGreaterThan(0)
    expect(openings.length).toBeGreaterThan(0)
    const { center, width, height } = board.db.pcb_board.list()[0]!
    const defects = strokes.flatMap(stroke => {
      const gap = Math.min(...openings.map(opening => strokeToOpening(stroke, opening)))
      const edge = Math.min(...[stroke.a, stroke.b].flatMap(point => [
        width! / 2 - Math.abs(point.x - center.x),
        height! / 2 - Math.abs(point.y - center.y),
      ])) - stroke.r
      return gap < 0.15 - 1e-6 || edge < 0.4 - 1e-6
        ? [`(${stroke.a.x.toFixed(2)}, ${stroke.a.y.toFixed(2)}) mask ${gap.toFixed(3)} mm, edge ${edge.toFixed(3)} mm`]
        : []
    })
    expect(defects).toEqual([])
  }, FIXTURE_RENDER_TIMEOUT)
}
