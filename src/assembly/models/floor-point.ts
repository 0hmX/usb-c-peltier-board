import { cuboid } from "./cuboid"

export const floorPoint = ({ x, y, top }: { x: number; y: number; top: number }) =>
  cuboid([0.06, 0.06, top - 17.4], [x, y, (top + 17.4) / 2])
