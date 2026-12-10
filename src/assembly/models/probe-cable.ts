import type { JscadOperation } from "jscad-planner"
import { connectorPlacements, connectorPoint, sensorPinLocal, type Point3 } from "../connector-placement"
import { thermalWireExits } from "../enclosure-models"
import { subtract } from "./subtract"
import { wirePolygons } from "./wire-polygons"

export function probeCable({ boardConnector, partName, probePoint }: { boardConnector: "J_HOT_SENSOR" | "J_COLD_SENSOR"; partName: string; probePoint: Point3 }) {
  const placement = connectorPlacements[boardConnector]
  const boardPoint = connectorPoint(placement, sensorPinLocal[boardConnector].pin2)
  const exit = thermalWireExits[boardConnector === "J_HOT_SENSOR" ? 2 : 3]!
  const join: Point3 = [exit[0] - 1.5, exit[1], exit[2]]
  const path: Point3[] = [join, [67, exit[1], exit[2]], [80, probePoint[1], probePoint[2]], probePoint]
  const conductors = [
    { pin: "pin1", signal: boardConnector === "J_HOT_SENSOR" ? "HOT_PROBE_3V3" : "COLD_PROBE_3V3", colorName: "red", color: [0.82, 0.06, 0.04] as Point3 },
    { pin: "pin2", signal: boardConnector === "J_HOT_SENSOR" ? "HOT_SENSOR_DATA" : "COLD_SENSOR_DATA", colorName: "yellow", color: [0.95, 0.76, 0.05] as Point3 },
    { pin: "pin3", signal: "GND", colorName: "black", color: [0.03, 0.03, 0.035] as Point3 },
  ].map(conductor => {
    const point = connectorPoint(placement, sensorPinLocal[boardConnector][conductor.pin as keyof typeof sensorPinLocal[typeof boardConnector]])
    return { ...conductor, boardPoint: point, path: [point, [point[0], point[1], point[2] + 4], [placement.pcbX + 7, point[1], 14], join] as Point3[] }
  })
  // Union discards child shape colors. Colored native polygons keep all three
  // vendor wire colors in one cable part, with no invented electrical anchors.
  const jacketColor: Point3 = [0.05, 0.055, 0.06]
  const pieces = [{ path, radius: 1.5, color: jacketColor }, ...conductors.map(c => ({ path: c.path, radius: 0.35, color: c.color }))]
  const polygons = pieces.flatMap(piece => wirePolygons({ points: piece.path.map(point => subtract(point, boardPoint)), radius: piece.radius, color: piece.color }))
  return { partName, boardConnector, boardPoint, path, probePoint, conductors, model: { type: "createGeom3", polygons } satisfies JscadOperation }
}
