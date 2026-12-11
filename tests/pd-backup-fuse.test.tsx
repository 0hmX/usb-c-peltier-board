import { beforeAll, expect, test } from "bun:test"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { component } from "./helpers/component"
import { loadGeneralPd } from "./helpers/general-pd-fixture"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

test("the backup PD fuse has derating headroom above the eFuse current limit", () => {
  const fuse = component("F_USB").manufacturer_part_number
  const rating = new Map([["0451007.MRL", 7], ["0451010.MRL", 10]]).get(fuse ?? "")
  if (!rating) throw new Error(`Unexpected PD fuse ${fuse}`)
  // Littelfuse's Fuseology guide recommends 75% of nominal at 25 °C.
  // The electronic limiter can reach 6.24 A at the high tolerance corner.
  expect(0.75 * rating).toBeGreaterThan(6.24)
})
