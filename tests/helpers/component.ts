import { generalPd } from "./general-pd-fixture"

export function component(name: string) {
  const part = generalPd.circuit.db.source_component.list().find(item => item.name === name)
  if (!part) throw new Error(`Missing component ${name}`)
  return part
}
