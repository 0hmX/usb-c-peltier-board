import type { JscadOperation } from "jscad-planner"
import { type Point3 } from "../connector-placement"
import { subtract } from "./subtract"
import { cuboid } from "./cuboid"

export const plugShape = ({ size, center, boardPoint, rotation }: { size: Point3; center: Point3; boardPoint: Point3; rotation: number }): JscadOperation => ({ type: "translate", vector: subtract(center, boardPoint),
    shape: { type: "rotateZ", angle: rotation, shape: cuboid(size, [0, 0, 0]) } })
