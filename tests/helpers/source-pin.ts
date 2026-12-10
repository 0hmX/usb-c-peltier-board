import { generalPd } from "./general-pd-fixture"
import { component } from "./component"

export function sourcePin(name: string, pin: number) {
  const port = generalPd.circuit.db.source_port.list().find(item =>
    item.source_component_id === component(name).source_component_id && item.pin_number === pin)
  if (!port) throw new Error(`Missing physical pin ${name}.${pin}`)
  return port
}
