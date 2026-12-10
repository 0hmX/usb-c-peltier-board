import type { JscadOperation } from "jscad-planner"

export const union = (shapes: JscadOperation[]): JscadOperation => ({ type: "union", shapes })
