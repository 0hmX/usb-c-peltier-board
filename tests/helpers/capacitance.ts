import { component } from "./component"

export function capacitance(name: string) {
  const part = component(name)
  if (!("capacitance" in part)) throw new Error(`Missing capacitance for ${name}`)
  return Number(part.capacitance)
}
