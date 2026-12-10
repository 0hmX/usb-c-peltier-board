import type { P } from "./types"

export const subtract = (a: P, b: P) => ({ x: a.x - b.x, y: a.y - b.y })
