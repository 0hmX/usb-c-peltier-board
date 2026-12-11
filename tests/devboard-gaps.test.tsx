import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { boardPinNets } from "./helpers/board-pin-nets"
import { findSourcePart } from "./helpers/find-source-part"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

test("the RP2040 can read the source offers over the PD sink I²C bus", () => {
  expect(boardPinNets(board, "U_PD.12")).toEqual(boardPinNets(board, "U_MCU.2"))
  expect(boardPinNets(board, "U_PD.13")).toEqual(boardPinNets(board, "U_MCU.3"))
})

test("a 5 V input can meet the converter's rising EN/UVLO threshold", () => {
  const high = findSourcePart(board, "R_DRIVER_EN_TOP")
  const low = findSourcePart(board, "R_DRIVER_EN_BOTTOM")
  if (high?.ftype !== "simple_resistor" || low?.ftype !== "simple_resistor") {
    throw new Error("Missing converter EN divider")
  }
  // TPS55289 datasheet section 6.5, typical rising EN/UVLO threshold.
  const risingThreshold = 1.23 * (1 + high.resistance / low.resistance)
  expect(risingThreshold).toBeLessThanOrEqual(5)
})

test("both TEC contacts are separate from board ground for polarity reversal", () => {
  expect(boardPinNets(board, "J_TEC.1")).toHaveLength(1)
  expect(boardPinNets(board, "J_TEC.2")).toHaveLength(1)
  expect(boardPinNets(board, "J_TEC.2")).not.toContain("GND")
})

test("the development board has no enclosure interlock harness", () => {
  const interlockParts = ["J_STOP", "J_THERMO", "U_BOARD_TEMP", "Q_INTERLOCK_KILL", "Q_LOOP_TEST"]
  expect(interlockParts.filter(name => findSourcePart(board, name))).toEqual([])
})
