import type { JscadPolygon3 } from "jscad-planner"
import { type Point3 } from "../connector-placement"
import { add } from "./add"
import { subtract } from "./subtract"
import { scaled } from "./scaled"
import { cross } from "./cross"
import { normalize } from "./normalize"

// Colored native polygons avoid a browser-incompatible CSG runtime import.
// Each cable is a closed tube through its authored path, with 12-sided rings.
export function wirePolygons({ points, radius, color }: { points: Point3[]; radius: number; color: Point3 }): JscadPolygon3[] {
  const rings = points.map((point, i) => {
    const tangent = normalize(subtract(points[Math.min(i + 1, points.length - 1)]!, points[Math.max(0, i - 1)]!))
    const u = normalize(cross(tangent, Math.abs(tangent[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]))
    const v = cross(tangent, u)
    return Array.from({ length: 12 }, (_, j) => {
      const angle = j * Math.PI / 6
      return add(point, add(scaled(u, radius * Math.cos(angle)), scaled(v, radius * Math.sin(angle))))
    })
  })
  const polygons: JscadPolygon3[] = [{ vertices: [...rings[0]!].reverse(), color }, { vertices: rings[rings.length - 1]!, color }]
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1]!, b = rings[i]!
    for (let j = 0; j < 12; j++) {
      const next = (j + 1) % 12
      polygons.push({ vertices: [a[j]!, a[next]!, b[next]!], color }, { vertices: [a[j]!, b[next]!, b[j]!], color })
    }
  }
  return polygons
}
