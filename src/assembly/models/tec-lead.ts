import type { JscadOperation } from "jscad-planner"
import { connectorPlacements, connectorPoint, tecPinLocal, type Point3 } from "../connector-placement"
import { subtract } from "./subtract"
import { wirePolygons } from "./wire-polygons"

export function tecLead({ pin, moduleCenter, partName, offset, color }: { pin: "pin1" | "pin2"; moduleCenter: Point3; partName: string; offset: number; color: Point3 }) {
  const boardPoint = connectorPoint(connectorPlacements.J_TEC, tecPinLocal[pin])
  const modulePoint: Point3 = [moduleCenter[0] - 20, moduleCenter[1] + offset, moduleCenter[2]]
  const initialBend: Point3 = [boardPoint[0], boardPoint[1], 16]
  const path: Point3[] = [boardPoint, initialBend, [66, boardPoint[1], 16],
    [83, moduleCenter[1] + offset, moduleCenter[2]], modulePoint]
  return { partName, boardConnector: "J_TEC", pin, boardPoint, modulePoint, path, position: boardPoint,
    displayName: pin === "pin1" ? "TEC positive lead · red · path illustration" : "TEC negative lead · black · path illustration",
    model: { type: "createGeom3", polygons: wirePolygons({ points: path.map(point => subtract(point, boardPoint)), radius: 0.75, color }) } satisfies JscadOperation }
}
