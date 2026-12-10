import type { Opening, P } from "./types"

export const rectangularOpening = (w: number, h: number) => (at: P): Opening => ({ kind: "poly", r: 0, points: [
  { x: at.x - w / 2, y: at.y - h / 2 }, { x: at.x + w / 2, y: at.y - h / 2 },
  { x: at.x + w / 2, y: at.y + h / 2 }, { x: at.x - w / 2, y: at.y + h / 2 }] })
