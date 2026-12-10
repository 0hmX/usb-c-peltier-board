import { connectorPlacements, connectorPoint, usbFaceLocal, type Point3 } from "../connector-placement"
import { add } from "./add"
import { subtract } from "./subtract"
import { scaled } from "./scaled"
import { colored } from "./colored"
import { union } from "./union"
import { plugShape } from "./plug-shape"
import { wire } from "./wire"

export function usbCable({ boardConnector, partName, branch, color }: { boardConnector: "J_USB" | "J_PROGRAM"; partName: string; branch: number; color: Point3 }) {
  const placement = connectorPlacements[boardConnector]
  const boardPoint = connectorPoint(placement, usbFaceLocal)
  const outward = subtract(connectorPoint(placement, [0, -1, 0]), connectorPoint(placement, [0, 0, 0]))
  const side: Point3 = [outward[1], -outward[0], 0]
  const plug = add(boardPoint, scaled(outward, 0.5))
  const path = [[24, 0], [45, 0], [60, 13], [66, 38]].map(([distance, bend]) =>
    add(add(plug, scaled(outward, distance!)), scaled(side, branch * bend!)))
  const rotation = (placement.pcbRotation + 90) * Math.PI / 180
  return { partName, boardConnector, boardPoint, path, position: boardPoint,
    displayName: boardConnector === "J_USB" ? "Cable Matters 201440 · PD power · envelope" : "Cable Matters 201440 · USB programming · envelope",
    model: colored(color, union([plugShape({ size: [7, 8.3, 3], center: plug, boardPoint, rotation }),
      plugShape({ size: [20, 11, 5.4], center: add(plug, scaled(outward, 14)), boardPoint, rotation }),
      wire({ points: path.map(point => subtract(point, boardPoint)), radius: 2.1, color })])) }
}
