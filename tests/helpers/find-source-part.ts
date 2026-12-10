import type { Circuit } from "tscircuit"

export const findSourcePart = (circuit: InstanceType<typeof Circuit>, name: string) =>
  circuit.db.source_component.list().find(part => part.name === name)
