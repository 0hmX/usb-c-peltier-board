import type { Circuit } from "tscircuit"
import { ownerName } from "./owner-name"

export function physicalSignature(c: InstanceType<typeof Circuit>) {
  return c.getCircuitJson().filter(item => item.type.startsWith("pcb_"))
    .map(item => {
      const pcbComponentId = "pcb_component_id" in item ? item.pcb_component_id : undefined
      const pcb = c.db.pcb_component.list().find(part => part.pcb_component_id === pcbComponentId)
      return JSON.stringify({ name: pcb && ownerName(c, pcb.source_component_id),
        ...Object.fromEntries(Object.entries(item).filter(([key]) => !key.endsWith("_id") && !key.endsWith("_ids"))) })
    }).sort()
}
