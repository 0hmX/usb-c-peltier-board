export type Point = { x: number, y: number }
export type Box = { minX: number, maxX: number, minY: number, maxY: number }

export const box = (center: Point, { width, height }: { width: number; height: number }): Box => ({
  minX: center.x - width / 2, maxX: center.x + width / 2,
  minY: center.y - height / 2, maxY: center.y + height / 2,
})
