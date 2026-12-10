import type { Opening, P } from "./types"

export const pillOpening = (w: number, h: number) => (at: P): Opening => w >= h
  ? { kind: "disk", r: h / 2, a: { x: at.x - (w - h) / 2, y: at.y }, b: { x: at.x + (w - h) / 2, y: at.y } }
  : { kind: "disk", r: w / 2, a: { x: at.x, y: at.y - (h - w) / 2 }, b: { x: at.x, y: at.y + (h - w) / 2 } }
