import { beforeAll, expect, test } from "bun:test"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { component } from "./helpers/component"
import { loadGeneralPd } from "./helpers/general-pd-fixture"
import { pinNet } from "./helpers/pin-net"
import { resistance } from "./helpers/resistance"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

test("the common gate of the PD load switch is protected at the surge clamp voltage", () => {
  const pullup = resistance("R_GATE_OFF") * 1.01
  const pulldown = resistance("R_GATE") * 0.99
  // TVS2200 maximum clamp voltage and AOS AO4407A gate-source absolute maximum.
  if (28.4 * pullup / (pullup + pulldown) > 25) {
    expect(component("D_PD_GATE_CLAMP").manufacturer_part_number).toBe("BZT52C15S")
    expect(pinNet("D_PD_GATE_CLAMP", 1)).toBe("PFET_SOURCE")
    expect(pinNet("D_PD_GATE_CLAMP", 2)).toBe("PD_GATE")
  }
})

test("the PD eFuse can recover after a fault when its MCU supply was lost", () => {
  // TPS26630 MODE is auto-retry only when pulled to GND.
  expect(pinNet("U_PD_EFUSE", 11)).toBe("GND")
  expect(pinNet("U_PD_EFUSE", 14)).toBe("EFUSE_FLT")
  expect(pinNet("U_MCU", 15)).toBe("EFUSE_FLT")
})
