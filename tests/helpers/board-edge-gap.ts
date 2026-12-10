import type { Circuit } from "tscircuit"

export function boardEdgeGap(circuit: InstanceType<typeof Circuit>, { x, y }: { x: number; y: number }) {
  const board = circuit.db.pcb_board.list()[0]!
  return Math.min(board.width! / 2 - Math.abs(x - board.center.x),
    board.height! / 2 - Math.abs(y - board.center.y))
}
