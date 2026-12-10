import { type Point3 } from "../connector-placement"

export const scaled = (a: Point3, scale: number): Point3 => a.map(v => v * scale) as Point3
