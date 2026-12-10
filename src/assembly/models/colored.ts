import type { JscadOperation } from "jscad-planner"
import { type Point3 } from "../connector-placement"

export const colored = (color: Point3, shape: JscadOperation): JscadOperation => ({ type: "colorize", color, shape })
