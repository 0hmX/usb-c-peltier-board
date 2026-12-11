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
  expect(boardPinNets(board, "J_TEC.1")).toEqual(["TEC_A"])
  expect(boardPinNets(board, "J_TEC.2")).toEqual(["TEC_B"])
  const diagonals = [
    ["A_HIGH", "TEC_POS", "TEC_A", "COOL"],
    ["B_LOW", "TEC_B", "GND", "COOL"],
    ["B_HIGH", "TEC_POS", "TEC_B", "HEAT"],
    ["A_LOW", "TEC_A", "GND", "HEAT"],
  ] as const
  for (const [leg, drain, source, mode] of diagonals) {
    for (const pin of [1, 2, 3]) expect(boardPinNets(board, `Q_TEC_${leg}.${pin}`)).toEqual([source])
    for (const pin of [5, 6, 7, 8, 9]) expect(boardPinNets(board, `Q_TEC_${leg}.${pin}`)).toEqual([drain])
    expect(boardPinNets(board, `U_TEC_${leg}.3`)).toEqual([source])
    expect(boardPinNets(board, `U_TEC_${leg}.4`)).toEqual([`TEC_GATE_${leg}`])
    expect(boardPinNets(board, `Q_TEC_${leg}.4`)).toEqual([`TEC_GATE_${leg}`])
    expect(boardPinNets(board, `U_TEC_${leg}.2`)).toEqual([`TEC_${mode}_LED_K`])
    expect(boardPinNets(board, `Q_${mode}_LED.3`)).toEqual([`TEC_${mode}_LED_K`])
    expect(boardPinNets(board, `Q_${mode}_LED.1`)).toEqual([`TEC_${mode}`])
  }
})

test("the development board has no enclosure interlock harness", () => {
  const interlockParts = ["J_STOP", "J_THERMO", "U_BOARD_TEMP", "Q_INTERLOCK_KILL", "Q_LOOP_TEST"]
  expect(interlockParts.filter(name => findSourcePart(board, name))).toEqual([])
})

test("the TEC bridge defaults to cooling direction and stays disabled at reset", () => {
  expect(boardPinNets(board, "U_MCU.14")).toEqual(["TEC_DIR"])
  expect(boardPinNets(board, "U_MCU.17")).toEqual(["BRIDGE_EN"])
  expect(boardPinNets(board, "U_TEC_DIR.6")).toEqual(["TEC_DIR"])
  expect(boardPinNets(board, "U_TEC_DIR.4")).toEqual(["BRIDGE_EN"])
  expect(boardPinNets(board, "U_TEC_DIR.3")).toEqual(["TEC_COOL"])
  expect(boardPinNets(board, "U_TEC_DIR.1")).toEqual(["TEC_HEAT"])
  for (const [resistor, net] of [["R_TEC_DIR_OFF", "TEC_DIR"], ["R_BRIDGE_EN_OFF", "BRIDGE_EN"]]) {
    expect(findSourcePart(board, resistor!)).toMatchObject({ resistance: 10_000 })
    expect(boardPinNets(board, `${resistor}.1`)).toEqual([net])
    expect(boardPinNets(board, `${resistor}.2`)).toEqual(["GND"])
  }
})

/* TPS2663 datasheet §8.3.7.1, Equation 5: I(OL) = 18 / R(ILIM in kΩ), ±7%
 * (§6.5: 4.02 kΩ gives 4.185 A minimum). A 100 W charger offers 20 V at 5 A. */
test.failing("the input eFuse passes a 100 W charger's full 5 A", () => {
  const ilim = findSourcePart(board, "R_PD_ILIM")
  if (ilim?.ftype !== "simple_resistor") throw new Error("R_PD_ILIM is not a resistor")
  const ilimOhms = ilim.resistance
  const minimumTripAmps = (18 / (ilimOhms / 1000)) * 0.93
  expect(minimumTripAmps).toBeGreaterThanOrEqual(5)
})
