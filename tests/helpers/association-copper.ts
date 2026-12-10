import type { RoutedCopperProps } from "../../src/board/routed-copper"

export const associationCopper = (): RoutedCopperProps => ({ vias: [], routes: [{ net: "N", sourceTraceId: "t",
  sourceTraceKey: JSON.stringify([["IC.pin1"], ["N"], 2, null]),
  route: [0, 1].map(x => ({ route_type: "wire", x, y: 0, layer: "top", width: 0.2 })) }] })
