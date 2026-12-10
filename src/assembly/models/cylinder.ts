import type { JscadOperation } from "jscad-planner"
import { type Point3 } from "../connector-placement"

export function cylinder({ radius, height, center, axis = "z" }: { radius: number; height: number; center: Point3; axis?: "x" | "y" | "z" }): JscadOperation {
  const shape: JscadOperation = { type: "cylinder", radius, height, resolution: 32 }
  return { type: "translate", vector: center, shape: axis === "z" ? shape :
    { type: axis === "x" ? "rotateY" : "rotateX", angle: Math.PI / 2, shape } }
}
