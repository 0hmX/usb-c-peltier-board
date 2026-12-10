import { type Point3 } from "../connector-placement"
import { scaled } from "./scaled"

export const normalize = (a: Point3) => scaled(a, 1 / Math.hypot(...a))
