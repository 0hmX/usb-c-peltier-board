import { generalPd } from "./general-pd-fixture"
import { sourcePin } from "./source-pin"

export function physicalPin(name: string, pin: number) {
  const port = sourcePin(name, pin)
  const placed = generalPd.circuit.db.pcb_port.list().find(item => item.source_port_id === port.source_port_id)
  if (!placed) throw new Error(`Missing PCB port ${name}.${pin}`)
  return placed
}
