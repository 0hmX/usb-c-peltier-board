import type { JscadOperation } from "jscad-planner"
import { connectorPlacements, connectorPoint, tecPinLocal, type Point3 } from "../connector-placement"
import { interlockExits, moduleCenter, stopPowerGland } from "../enclosure-models"
import { subtract } from "./subtract"
import { wirePolygons } from "./wire-polygons"

export function tecLead({ pin, partName, offset, color }: { pin: "pin1" | "pin2"; partName: string; offset: number; color: Point3 }) {
  const boardPoint = connectorPoint(connectorPlacements.J_TEC, tecPinLocal[pin])
  const modulePoint: Point3 = [moduleCenter[0] - 20, moduleCenter[1] + offset, moduleCenter[2]]
  const initialBend: Point3 = [boardPoint[0], boardPoint[1], 16]
  const path: Point3[] = pin === "pin1"
    ? [boardPoint, initialBend, [18, boardPoint[1], 21], [18, -33, 21], interlockExits[2]!,
      [16, -53, 17], [44, -53, 13], stopPowerGland, [40, -74, 12], [26, -84, 17],
      [27, -88, 16], [39, -74, 11], [42.5, -70, 10], [53, -63, 10], [69, -21, 10],
      [85, -9, 18], [105, -9, 18], [123, -9, 18], [137, -9, 18], [89, -1, 9],
      [83, moduleCenter[1] + offset, moduleCenter[2]], modulePoint]
    : [boardPoint, initialBend, [connectorPlacements.J_TEC.pcbX + 15, boardPoint[1], 16],
      [66, boardPoint[1], 16], [83, moduleCenter[1] + offset, moduleCenter[2]], modulePoint]
  return { partName, boardConnector: "J_TEC", pin, boardPoint, modulePoint, path, position: boardPoint,
    displayName: pin === "pin1" ? "TEC positive harness via STOP, thermostat and one-shot link" : "TEC negative lead · black · path illustration",
    model: { type: "createGeom3", polygons: wirePolygons({ points: path.map(point => subtract(point, boardPoint)), radius: 0.75, color }) } satisfies JscadOperation }
}
