import { generalPd } from "./general-pd-fixture"
import { pinNet } from "./pin-net"

export function directCapacitance(rail: string) {
  return generalPd.circuit.db.source_component.list().reduce((sum, part) => {
    if (!("capacitance" in part)) return sum
    const nets = [pinNet(part.name, 1), pinNet(part.name, 2)]
    return nets.includes(rail) && nets.includes("GND")
      ? sum + Number(part.capacitance) : sum
  }, 0)
}
