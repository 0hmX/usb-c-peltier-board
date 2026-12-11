import { beforeAll, expect, test } from "bun:test"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { component } from "./helpers/component"
import { loadGeneralPd } from "./helpers/general-pd-fixture"
import { pinNet } from "./helpers/pin-net"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

test("the PD controller bypass capacitor is rated for the fused-rail surge", () => {
  expect(pinNet("C_PD_VBUS", 1)).toBe("VBUS_FUSED")
  expect(pinNet("C_PD_VBUS", 2)).toBe("GND")
  const capacitor = component("C_PD_VBUS")
  if (capacitor.ftype !== "simple_capacitor") throw new Error("C_PD_VBUS must be a capacitor")
  expect(capacitor.capacitance).toBeCloseTo(1e-6, 12)
  // TI TVS2200 specifies up to 28.4 V on the protected rail at its rated surge current.
  expect(capacitor.max_voltage_rating).toBeGreaterThanOrEqual(28.4)
})
