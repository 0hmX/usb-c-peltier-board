import type { Circuit } from "tscircuit"

export function ownerName(c: InstanceType<typeof Circuit>, id: string | undefined) {
  return c.db.source_component.list().find(part => part.source_component_id === id)?.name
}
