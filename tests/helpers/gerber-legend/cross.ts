import type { P } from "./types"

export const cross = (a: P, b: P) => a.x * b.y - a.y * b.x
