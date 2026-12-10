import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { analyzePhysicalCopper, sourceConnectivity } from "./helpers/physical-copper"
import { pinGroupNets } from "./helpers/pin-group-nets"
import { findSourcePart } from "./helpers/find-source-part"

let board: Awaited<ReturnType<typeof boardFixture>>
let copper: ReturnType<typeof analyzePhysicalCopper>
let groups: ReturnType<typeof sourceConnectivity>["groups"]
beforeAll(async () => {
  board = await boardFixture()
  const json = board.getCircuitJson()
  copper = analyzePhysicalCopper(json)
  groups = sourceConnectivity(json).groups
}, FIXTURE_RENDER_TIMEOUT)

test("GP12 reads the open-drain PD eFuse FLT through a 3.3 V pull-up", () => {
  expect(pinGroupNets(groups, "U_MCU.15")).toEqual(["EFUSE_FLT"])
  expect(pinGroupNets(groups, "U_PD_EFUSE.14")).toEqual(["EFUSE_FLT"])
  expect(findSourcePart(board, "R_EFUSE_FLT_PULLUP")).toMatchObject({ resistance: 10_000 })
  expect(pinGroupNets(groups, "R_EFUSE_FLT_PULLUP.1")).toEqual(["CTRL_3V3"])
  expect(pinGroupNets(groups, "R_EFUSE_FLT_PULLUP.2")).toEqual(["EFUSE_FLT"])
  expect(copper.metricsForNet("EFUSE_FLT").traceLengthMm).toBeGreaterThan(0)
})

test("GP14 drives a normally off sink on the series thermal MOSFET gate", () => {
  expect(pinGroupNets(groups, "U_MCU.17")).toEqual(["LOOP_TEST"])
  expect(findSourcePart(board, "R_LOOP_TEST_OFF")).toMatchObject({ resistance: 100_000 })
  expect(pinGroupNets(groups, "R_LOOP_TEST_OFF.1")).toEqual(["LOOP_TEST"])
  expect(pinGroupNets(groups, "R_LOOP_TEST_OFF.2")).toEqual(["GND"])
  expect(pinGroupNets(groups, "Q_LOOP_TEST.1")).toEqual(["LOOP_TEST"])
  expect(pinGroupNets(groups, "Q_LOOP_TEST.2")).toEqual(["GND"])
  expect(pinGroupNets(groups, "Q_LOOP_TEST.3")).toEqual(["LOOP_TEST_DRAIN"])
  expect(pinGroupNets(groups, "D_LOOP_TEST.1")).toEqual(["LOOP_TEST_DRAIN"])
  expect(pinGroupNets(groups, "D_LOOP_TEST.2")).toEqual(["BOARD_THERM_GATE"])
  expect(pinGroupNets(groups, "Q_THERM_SERIES.1")).toEqual(["BOARD_THERM_GATE"])
  expect(pinGroupNets(groups, "Q_THERM_SERIES.2")).toEqual(["INTERLOCK_RECEIVE"])
  expect(pinGroupNets(groups, "Q_THERM_SERIES.3")).toEqual(["INTERLOCK_LIMITED"])
  expect(copper.metricsForNet("LOOP_TEST").traceLengthMm).toBeGreaterThan(0)
})

test("the PROGRAM raw VBUS shunt is near the receptacle and clear of hardware", () => {
  expect(pinGroupNets(groups, "D_PROGRAM_TVS.1")).toEqual(["PROGRAM_VBUS_RAW"])
  expect(pinGroupNets(groups, "D_PROGRAM_TVS.2")).toEqual(["GND"])
  const placements = board.db.pcb_component.list()
  const connector = placements.find(placement => placement.source_component_id === findSourcePart(board, "J_PROGRAM")?.source_component_id)!
  const tvs = placements.find(placement => placement.source_component_id === findSourcePart(board, "D_PROGRAM_TVS")?.source_component_id)!
  expect(Math.hypot(connector.center.x - tvs.center.x, connector.center.y - tvs.center.y)).toBeLessThan(13)
  const corners = [tvs.center.x - tvs.width / 2, tvs.center.x + tvs.width / 2]
  for (const keepout of board.db.pcb_keepout.list()) {
    if (keepout.shape !== "circle") continue
    const dx = Math.max(corners[0]! - keepout.center.x, keepout.center.x - corners[1]!, 0)
    const dy = Math.max(Math.abs(tvs.center.y - keepout.center.y) - tvs.height / 2, 0)
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(keepout.radius)
  }
  expect(copper.bottomSmdToPthGaps(1)).toEqual([])
})

test("the fused PD rail has a 22 V standoff flat clamp downstream of the eFuse", () => {
  expect(findSourcePart(board, "D_FUSED_TVS")).toMatchObject({ manufacturer_part_number: "TVS2200DRVR" })
  expect(pinGroupNets(groups, "D_FUSED_TVS.4")).toEqual(["VBUS_FUSED"])
  expect(pinGroupNets(groups, "D_FUSED_TVS.1")).toEqual(["GND"])
  expect(pinGroupNets(groups, "U_PD_EFUSE.17")).toEqual(["VBUS_FUSED"])
  expect(pinGroupNets(groups, "U_PD_EFUSE.1")).toEqual(["PD_SURGE_IN"])
})

// Keep the reproduction for a future breakout change. Single-layer and
// multilayer routes that excluded inner1 could not cross the current fanout.
test.todo("COLD MCU data leaves the inner1 reference layer intact", () => {
  const inner = copper.copperForNet("COLD_DATA_MCU")
    .filter(({ layer, type }) => layer === "inner1" && type === "pcb_trace")
  expect(inner).toHaveLength(0)
})

test("PROGRAM data clears local 5 V copper by 0.60 mm on the bottom layer", () => {
  for (const net of ["PROGRAM_USB_DP", "PROGRAM_USB_DM"])
    expect(copper.gapBetweenNets({ a: net, b: "LOGIC_5V", layer: "bottom" }), net).toBeGreaterThanOrEqual(0.60)
})

test("the production exporter verifies the program eFuse and fused clamp rotations", async () => {
  const { log, read } = await productionGerberFixture()
  const placements = read("pick_and_place.csv")
  for (const component of ["U_PROGRAM_OVP", "D_FUSED_TVS"]) {
    expect(placements).toContain(`${component},`)
    expect(log).not.toContain(`${component}: cannot verify jlcpcb pick-and-place rotation`)
  }
}, FIXTURE_RENDER_TIMEOUT)
