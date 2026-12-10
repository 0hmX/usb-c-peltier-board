import type { loadJscadPlan } from "circuit-json-to-gltf"

type MeshVertex = ReturnType<typeof loadJscadPlan>["triangles"][number]["vertices"][number]

export function nearPoint(
  vertices: MeshVertex[],
  { point, radius, origin }: { point: readonly number[]; radius: number; origin: { x: number; y: number; z: number } },
) {
  return vertices.some(vertex => Math.hypot(vertex.x + origin.x - point[0]!,
    vertex.y + origin.z - point[2]!, vertex.z + origin.y - point[1]!) <= radius)
}
