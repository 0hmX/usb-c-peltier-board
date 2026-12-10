import { type Point3 } from "../connector-placement"

export const subtract = (a: Point3, b: Point3): Point3 => a.map((v, i) => v - b[i]!) as Point3
