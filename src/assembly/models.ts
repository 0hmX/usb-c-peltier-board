import { boardMounts, boardSize } from "../board/board-outline"
import type { JscadOperation } from "jscad-planner"
import { fanPosition, thermalWireExits } from "./enclosure-models"
import fanMesh from "./assets/noctua-nf-a8-pwm.mesh.json"
import { connectorPlacements, connectorPoint, fanLocatorLocal, fanPinLocal, type Point3 } from "./connector-placement"

import { subtract } from "./models/subtract"
import { union } from "./models/union"
import { colored } from "./models/colored"
import { cuboid } from "./models/cuboid"
import { wirePolygons } from "./models/wire-polygons"
import { usbCable } from "./models/usb-cable"
import { tecLead } from "./models/tec-lead"
import { probeCable } from "./models/probe-cable"
import { boxPolygons } from "./models/box-polygons"

// The first article sets the final height from the longest underside lead.
const standoffHeight = 8
const sheetTop = -boardSize.thickness - standoffHeight
export const insulatingMountModel = colored([0.31, 0.34, 0.39], union([
  cuboid([boardSize.width, boardSize.height, 1], [boardSize.outlineOffsetX, boardSize.outlineOffsetY, sheetTop - 0.5]),
  ...boardMounts.map(([x, y]): JscadOperation => ({
    type: "translate", vector: [x, y, sheetTop + standoffHeight / 2],
    shape: { type: "cylinder", radius: 3, height: standoffHeight, resolution: 24 },
  })),
]))

export const moduleModel = colored([0.965, 0.969, 0.965], union([
  cuboid([38.5, 38.5, 2.2], [0, 0, 0]),
  ...[-1.45, 1.45].map(z => cuboid([40, 40, 0.7], [0, 0, z])),
]))

export const usbPdCable = usbCable({ boardConnector: "J_USB", partName: "USB_PD_CABLE", branch: 1, color: [0.19, 0.21, 0.25] })
export const usbProgramCable = usbCable({ boardConnector: "J_PROGRAM", partName: "USB_PROGRAM_CABLE", branch: -1, color: [0.68, 0.73, 0.79] })
export const tecPositiveLead = tecLead({ pin: "pin1", partName: "TEC_POS_LEAD", offset: -3, color: [0.78, 0.17, 0.21] })
export const tecNegativeLead = tecLead({ pin: "pin2", partName: "TEC_NEG_LEAD", offset: 3, color: [0.125, 0.14, 0.17] })

// Selected HiLetgo B00M1PM55K housing dimensions are not published/verified.
// These cylinders are explicitly illustrative, not seller-specified dimensions.
const probeBodyLengthMm = 50, probeBodyDiameterMm = 6
const probeModel: JscadOperation = { type: "rotateY", angle: Math.PI / 2,
  shape: { type: "cylinder", height: probeBodyLengthMm, radius: probeBodyDiameterMm / 2 },
  material: { color: [0.72, 0.75, 0.77], metalness: 0.8, roughness: 0.3 } }
export const hotProbe = { partName: "HOT_PROBE", position: [112, 47.6, 19.8] as Point3, model: probeModel,
  cableEndPoint: [87, 47.6, 19.8] as Point3, bodyLengthMm: probeBodyLengthMm, bodyDiameterMm: probeBodyDiameterMm }
export const coldProbe = { partName: "COLD_PROBE", position: [112, 9, 25.5] as Point3, model: probeModel,
  cableEndPoint: [87, 9, 25.5] as Point3, bodyLengthMm: probeBodyLengthMm, bodyDiameterMm: probeBodyDiameterMm }

export const hotProbeCable = probeCable({ boardConnector: "J_HOT_SENSOR", partName: "HOT_PROBE_CABLE", probePoint: hotProbe.cableEndPoint })
export const coldProbeCable = probeCable({ boardConnector: "J_COLD_SENSOR", partName: "COLD_PROBE_CABLE", probePoint: coldProbe.cableEndPoint })
// Offline tessellation of Noctua's NF-A8 family public STEP: manufacturer
// external/mounting geometry, including pads. Noctua modifies internal details.
export const fan = { partName: "FAN_DEFAULT", position: fanPosition,
  cableEndPoint: [72, -15, -15] as Point3, bodyDimensionsMm: [81, 81, 27], mountingHoleSpacingMm: 71.5,
  model: { type: "createGeom3", polygons: fanMesh.meshes.flatMap(mesh => mesh.triangles.map(indices => ({
    vertices: indices.map(index => mesh.vertices[index]!) as Point3[], color: mesh.color as Point3,
  }))) } satisfies JscadOperation }

const fanBoardPoint = connectorPoint(connectorPlacements.J_FAN, [0, 0.98001455, 6.8])
const fanJoin: Point3 = [fanBoardPoint[0], fanBoardPoint[1], 22]
const fanColors = [
  { pin: "pin1", signal: "GND", colorName: "black", boardConnected: true, color: [0.03, 0.03, 0.035] as Point3 },
  { pin: "pin2", signal: "FAN_12V_OUT", colorName: "yellow", boardConnected: true, color: [0.95, 0.76, 0.05] as Point3 },
  { pin: "pin3", signal: "FAN_TACH_RAW", colorName: "green", boardConnected: true, color: [0.04, 0.5, 0.12] as Point3 },
  { pin: "pin4", signal: "PWM_NC", colorName: "blue", boardConnected: false, color: [0.04, 0.18, 0.85] as Point3 },
]
const fanConductors = fanColors.map(conductor => {
  const boardPoint = connectorPoint(connectorPlacements.J_FAN, fanPinLocal[conductor.pin as keyof typeof fanPinLocal])
  return { ...conductor, boardPoint, path: [boardPoint, [boardPoint[0], boardPoint[1], 11.6], fanJoin] as Point3[] }
})
// Cable centerline through the chassis anchors. Take up surplus length at the dry saddle.
const fanPath: Point3[] = [fanJoin, thermalWireExits[4]!, [66, -28, 22], [67, -28, -15],
  [67, -15, -15], fan.cableEndPoint]
const fanLocatorPoint = connectorPoint(connectorPlacements.J_FAN, fanLocatorLocal)
export const fanCable = { partName: "FAN_CABLE", boardConnector: "J_FAN", boardPoint: fanBoardPoint,
  locatorPoint: fanLocatorPoint, path: fanPath, fanPoint: fan.cableEndPoint, cableLengthMm: 200,
  conductors: fanConductors,
  model: { type: "createGeom3", polygons: [
    ...boxPolygons([0, 0, 0.55], [4.2, 10.2, 8.5]),
    ...boxPolygons([fanLocatorPoint[0] - fanBoardPoint[0], fanLocatorPoint[1] - fanBoardPoint[1], 0.55], [0.6, 7.62, 4]),
    ...wirePolygons({ points: fanPath.map(p => subtract(p, fanBoardPoint)), radius: 1.6, color: [0.05, 0.055, 0.06] }),
    ...fanConductors.flatMap(c => wirePolygons({ points: c.path.map(p => subtract(p, fanBoardPoint)), radius: 0.35, color: c.color })),
  ] } satisfies JscadOperation }
export const assemblyConnections = [usbPdCable, usbProgramCable, tecPositiveLead, tecNegativeLead, hotProbeCable, coldProbeCable, fanCable]
