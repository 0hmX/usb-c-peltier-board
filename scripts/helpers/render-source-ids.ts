import { cloneElement, isValidElement, type ReactElement } from "react"
import { Circuit } from "tscircuit"
import type { BoardProps } from "tscircuit"
import { withoutPhysicalCopper } from "./without-physical-copper"

export async function renderSourceIds(board: ReactElement) {
  const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
  const logicalBoard = withoutPhysicalCopper(board)
  if (!isValidElement<BoardProps & { partsEngineDisabled?: boolean }>(logicalBoard)) throw new Error("Expected a logical board element")
  circuit.add(cloneElement(logicalBoard, {
    routingDisabled: true, routeRemaining: false, schematicDisabled: true, partsEngineDisabled: true,
  }))
  await circuit.renderUntilSettled()
  return circuit.getCircuitJson()
}
