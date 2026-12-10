import type { JscadOperation } from "jscad-planner"

export const cut = (solid: JscadOperation, ...holes: JscadOperation[]): JscadOperation =>
  ({ type: "subtract", shapes: [solid, ...holes] })
