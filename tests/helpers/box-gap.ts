import type { Box } from "./box"

export const boxGap = (a: Box, b: Box) => Math.hypot(
  Math.max(0, a.minX - b.maxX, b.minX - a.maxX),
  Math.max(0, a.minY - b.maxY, b.minY - a.maxY),
)
