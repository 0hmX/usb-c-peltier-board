import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import { thermalDimensionMatches } from "./thermal-dimension-matches"
import { sourceConnectivity } from "./physical-copper"

// These exact exposed-pad arrays require the filled, planarized and capped
// process in docs/pcb-fabrication.md. No other same-net via-in-pad is exempt.
export const THERMAL_ARRAYS = [
  { component: "U_MCU", pin: 57, x: [-0.8, 0, 0.8], y: [-15.8, -15, -14.2] },
  { component: "U_PD", pin: 25, x: [-24.7, -23.3], y: [17.8, 19.2] },
  { component: "U_PD_EFUSE", pin: 25, x: [-32.8, -31.6], y: [20.62, 21.62] },
] as const

export function inspectThermalVias(json: AnyCircuitElement[]) {
  const db = cju(json)
  const ground = db.source_net.getWhere({ name: "GND" })
  const source = sourceConnectivity(json)
  const vias = db.pcb_via.list()
  const allowedErrorIds = new Set<string>(), missing: string[] = [], invalid: string[] = []
  for (const array of THERMAL_ARRAYS) {
    const key = `${array.component}.${array.pin}`
    const sourcePort = source.ports.get(key)
    const port = db.pcb_port.getWhere({ source_port_id: sourcePort })
    const pad = port && db.pcb_smtpad.getWhere({ pcb_port_id: port.pcb_port_id })
    const isGround = source.groups.some(g => g.nets.includes("GND") && g.ports.includes(key))
    for (const x of array.x) for (const y of array.y) {
      const label = `${key}@${x},${y}`
      const matches = vias.filter(via => thermalDimensionMatches(via.x, x) && thermalDimensionMatches(via.y, y))
      if (matches.length !== 1) { missing.push(label); continue }
      const via = matches[0]!
      if (!ground || !isGround || !pad || pad.shape !== "rect" ||
          via.source_net_id !== ground.source_net_id ||
          !thermalDimensionMatches(via.hole_diameter, 0.3) || !thermalDimensionMatches(via.outer_diameter, 0.6) ||
          [...via.layers].sort().join() !== "bottom,inner1,inner2,top" ||
          Math.abs(via.x - pad.x) + via.outer_diameter / 2 > pad.width / 2 + 1e-6 ||
          Math.abs(via.y - pad.y) + via.outer_diameter / 2 > pad.height / 2 + 1e-6) {
        invalid.push(label)
        continue
      }
      allowedErrorIds.add(`via_in_pad_${via.pcb_via_id}_${pad.pcb_smtpad_id}`)
    }
  }
  return { allowedErrorIds, missing, invalid }
}
