import type { RoutedCopperProps } from "../../src/board/routed-copper"

export const formatRoutedCopper = (copper: RoutedCopperProps) => JSON.stringify(copper, null, 2)
  .replace(/\{\n(?:[ \t]+"[^\n]*\n)+[ \t]*\}/g, object => object.replace(/\n\s*/g, " ")) + "\n"
