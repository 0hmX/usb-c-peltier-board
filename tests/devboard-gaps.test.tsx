import { beforeAll, expect, test } from "bun:test"
import { boardFixture, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { boardPinNets } from "./helpers/board-pin-nets"
import { findSourcePart } from "./helpers/find-source-part"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

test("the RP2040 can read the source offers over the PD sink I²C bus", () => {
  expect(boardPinNets(board, "U_MCU.2")).toEqual(["I2C_SDA"])
  expect(boardPinNets(board, "U_MCU.3")).toEqual(["I2C_SCL"])
  expect(boardPinNets(board, "U_PD.6")).toEqual(boardPinNets(board, "U_MCU.2"))
  expect(boardPinNets(board, "U_PD.7")).toEqual(boardPinNets(board, "U_MCU.3"))
})

test("a 5 V input can meet the converter's rising EN/UVLO threshold", () => {
  expect(findSourcePart(board, "R_DRIVER_EN_TOP")).toBeUndefined()
  expect(boardPinNets(board, "U_DRIVER.7")).toEqual(["VBUS_QUALIFIED"])
  expect(boardPinNets(board, "R_KILL_DRIVE.1")).toEqual(boardPinNets(board, "U_MCU.4"))
  expect(boardPinNets(board, "R_KILL_DRIVE.2")).toEqual(boardPinNets(board, "U_DRIVER.1"))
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
