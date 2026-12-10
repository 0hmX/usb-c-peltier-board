import type { JscadOperation } from "jscad-planner"
import { type Point3 } from "../connector-placement"

export const cuboid = (size: Point3, center: Point3): JscadOperation => ({ type: "translate", vector: center, shape: { type: "cuboid", size } })
