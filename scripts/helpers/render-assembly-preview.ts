import { renderGLTFToPNGFromGLB } from "poppygl"
import { dot } from "./dot"
import { normalizeVector } from "./normalize-vector"

type GltfGeometry = {
  nodes: { mesh?: number; translation?: number[] }[]
  meshes: { primitives: { attributes: { POSITION: number } }[] }[]
  accessors: { min: number[]; max: number[] }[]
}

export function renderAssemblyPreview(glb: ArrayBuffer) {
  // The exporter bakes rotations into meshes and uses translated, flat nodes.
  // Fit actual GLB bounds, including accessories beyond the PCB, in an elevated view.
  const bytes = Buffer.from(glb)
  const model = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as GltfGeometry
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const node of model.nodes) for (const primitive of model.meshes[node.mesh ?? -1]?.primitives ?? []) {
    const bounds = model.accessors[primitive.attributes.POSITION]!, offset = node.translation ?? [0, 0, 0]
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i]!, bounds.min[i]! + offset[i]!); max[i] = Math.max(max[i]!, bounds.max[i]! + offset[i]!) }
  }
  const center = min.map((v, i) => (v + max[i]!) / 2)
  const direction = normalizeVector([-0.35, 0.8, -0.7]), right = normalizeVector([direction[2]!, 0, -direction[0]!])
  const up = [-direction[1]! * right[2]!, direction[2]! * right[0]! - direction[0]! * right[2]!, direction[1]! * right[0]!]
  const tanY = Math.tan(43 * Math.PI / 360), tanX = tanY * 1600 / 900
  let distance = 0
  for (const x of [min[0]!, max[0]!]) for (const y of [min[1]!, max[1]!]) for (const z of [min[2]!, max[2]!]) {
    const point = [x, y, z].map((v, i) => v - center[i]!)
    distance = Math.max(distance, dot(point, direction) + Math.max(Math.abs(dot(point, right)) / tanX, Math.abs(dot(point, up)) / tanY))
  }
  const camPos = center.map((v, i) => v + direction[i]! * distance * 1.12) as [number, number, number]
  return renderGLTFToPNGFromGLB(new Uint8Array(glb), { width: 1600, height: 900, supersampling: 2, realistic: true,
    camPos, lookAt: center as [number, number, number], fov: 43, backgroundColor: "#f3f6fa" })
}
