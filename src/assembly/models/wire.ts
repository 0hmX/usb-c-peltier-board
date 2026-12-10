import type { JscadOperation } from "jscad-planner"
import { type Point3 } from "../connector-placement"
import { add } from "./add"
import { subtract } from "./subtract"
import { scaled } from "./scaled"
import { colored } from "./colored"
import { union } from "./union"

export function wire({ points, radius, color }: { points: Point3[]; radius: number; color: Point3 }): JscadOperation {
  const shapes: JscadOperation[] = points.map(center => ({ type: "sphere", radius, center, resolution: 12 }))
  for (let i = 1; i < points.length; i++) {
    const delta = subtract(points[i]!, points[i - 1]!), length = Math.hypot(...delta)
    const center = scaled(add(points[i]!, points[i - 1]!), 0.5)
    shapes.push({ type: "translate", vector: center, shape: { type: "rotateZ", angle: Math.atan2(delta[1], delta[0]),
      shape: { type: "rotateY", angle: Math.acos(delta[2] / length),
        shape: { type: "cylinder", radius, height: length, resolution: 12 } } } })
  }
  return colored(color, union(shapes))
}
