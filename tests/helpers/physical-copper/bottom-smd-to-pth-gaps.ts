import { EPS, type CopperNode } from "./types"
import { touches } from "./touches"

export function bottomSmdToPthGaps(minimum: number, nodes: CopperNode[]) {
  const bottom = nodes.filter(node => node.layer === "bottom")
  const lands = bottom.filter(({ type }) => type === "pcb_plated_hole")
  return bottom.filter(({ type }) => type === "pcb_smtpad").flatMap(pad => lands.flatMap(land => {
    const actual = touches(pad.shape, land.shape) ? 0 : pad.shape.distanceTo(land.shape)[0]
    return actual < minimum - EPS
      ? [{ smd: pad.port ?? pad.id, pth: land.port ?? land.id, gapMm: Number(actual.toFixed(3)) }]
      : []
  }))
}
