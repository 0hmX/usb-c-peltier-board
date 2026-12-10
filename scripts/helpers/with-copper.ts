import { Children, cloneElement, isValidElement, type ReactElement } from "react"
import type { GeneralPdDriverBoard } from "../../src/board/general-pd"
import { RoutedCopper, type RoutedCopperProps } from "../../src/board/routed-copper"

export function withCopper(board: ReturnType<typeof GeneralPdDriverBoard>, copper: RoutedCopperProps) {
  let replacements = 0
  const children = Children.map(board.props.children, child => {
    if (!isValidElement(child) || child.type !== RoutedCopper) return child
    replacements++
    return cloneElement(child as ReactElement<RoutedCopperProps>, copper)
  })
  if (replacements !== 1) throw new Error(`Expected one board RoutedCopper component, found ${replacements}`)
  return cloneElement(board, { routingDisabled: false, routeRemaining: false, partsEngineDisabled: true }, children)
}
