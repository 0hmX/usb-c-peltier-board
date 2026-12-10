import type { Circuit } from "tscircuit"
import { loadJscadPlan } from "circuit-json-to-gltf"

type PartName = string
const meshes = new Map<PartName, ReturnType<typeof loadJscadPlan>>()

export function externalGeometry(device: InstanceType<typeof Circuit>, name: PartName) {
  const source = device.db.source_component.list().find(part => part.name === name)!
  const cad = device.db.cad_component.list().find(model => model.source_component_id === source.source_component_id)!
  let mesh = meshes.get(name)
  if (!mesh) { mesh = loadJscadPlan(cad.model_jscad!); meshes.set(name, mesh) }
  return { source, cad, mesh }
}
