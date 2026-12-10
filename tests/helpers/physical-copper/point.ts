import { Point } from "@flatten-js/core"

export const point = (p: { x: number; y: number }) => new Point(p.x, p.y)
