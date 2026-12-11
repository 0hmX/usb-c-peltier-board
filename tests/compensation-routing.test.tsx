import { expect, test } from "bun:test"
import { savedCopper } from "../src/board/saved-copper"

test("the compensation capacitor branch has at least 0.25 mm copper", () => {
  const branch = savedCopper.routes.find(trace => trace.net === "DRIVER_COMP" &&
    trace.sourceTraceKey?.includes("C_COMP_POLE.pin1"))
  if (!branch) throw new Error("Missing compensation capacitor branch")
  const wires = branch.route.filter(point => point.route_type === "wire")
  expect(wires.length).toBeGreaterThanOrEqual(2)
  expect(Math.min(...wires.map(point => point.width))).toBeGreaterThanOrEqual(0.25)
})
