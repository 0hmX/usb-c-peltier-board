import type { JscadOperation } from "jscad-planner"
import { boardMounts } from "../board/board-outline"
import { connectorPlacements, connectorPoint, usbFaceLocal, type Point3 } from "./connector-placement"

const plastic: Point3 = [0.17, 0.23, 0.29]
const frame: Point3 = [0.26, 0.35, 0.42]
const aluminum: Point3 = [0.67, 0.72, 0.76]
const block = (size: Point3, center: Point3): JscadOperation => ({ type: "translate", vector: center, shape: { type: "cuboid", size } })
const join = (shapes: JscadOperation[]): JscadOperation => ({ type: "union", shapes })
const cut = (solid: JscadOperation, ...holes: JscadOperation[]): JscadOperation =>
  ({ type: "subtract", shapes: [solid, ...holes] })
const paint = (color: Point3, shape: JscadOperation): JscadOperation => ({ type: "colorize", color, shape })
function cylinder(radius: number, height: number, center: Point3, axis: "x" | "y" | "z" = "z"): JscadOperation {
  const shape: JscadOperation = { type: "cylinder", radius, height, resolution: 32 }
  return { type: "translate", vector: center, shape: axis === "z" ? shape :
    { type: axis === "x" ? "rotateY" : "rotateX", angle: Math.PI / 2, shape } }
}

const stopPanelY = -126
export const moduleCenter: Point3 = [127, 24, 18.8]
export const fanPosition: Point3 = [127, 24, -23.4]
export const thermalWireExits: Point3[] = [[53, 20.5, 16], [53, 25.5, 16], [53, 11, 14], [53, -6.75, 14], [53, -28, 22]]
const usbFaces = [connectorPlacements.J_USB, connectorPlacements.J_PROGRAM]
  .map(placement => connectorPoint(placement, usbFaceLocal))
const centerX = -1.5
const floorZ = -12.1
const lidZ = 37

const tray = paint(plastic, cut(
  block([117, 86, 49.1], [centerX, 0, 11.85]),
  block([112, 81, 49], [centerX, 0, 14]),
  ...usbFaces.map(([, y, z]) => block([8, 13.6, 9], [-57, y, z])),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 2.3 : 3, 8, [54.6, y, z], "x")),
  ...boardMounts.map(([x, y]) => cylinder(1.7, 6, [x, y, floorZ])),
))

const bezels = paint(frame, join(usbFaces.map(([x, y, z]) =>
  cut(block([3, 18, 12], [x - 1.5, y, z]),
    block([6, 11, 6], [x - 1.5, y, z]),
    block([1.2, 12.4, 7.2], [x - 2.7, y, z])))))

const lid = paint(frame, cut(block([117, 86, 3], [centerX, 0, lidZ + 0.9]),
  ...[[-56.6, -39], [-56.6, 39], [53.6, -39], [53.6, 39]].map(([x, y]) =>
    cylinder(1.6, 5, [x!, y!, lidZ])),
  ...[23.7, 26.5, 29.3].map(x => cylinder(0.9, 5, [x, -16, lidZ]))))

// Separate enclosure keeps the M8 power terminals clear of the PCB and USB plugs.
const stopPanel = paint(plastic, cut(
  block([75, 70, 85], [5, stopPanelY + 34, 19]),
  block([69, 64, 79], [5, stopPanelY + 34, 19]),
  cylinder(12.5, 8, [5, stopPanelY, 19], "y"),
  ...[-19, 29].map(x => cylinder(2.75, 8, [x, stopPanelY, 19], "y")),
  cylinder(5, 8, [42.5, stopPanelY + 56, 19], "x"),
))
const stopHead = paint([0.79, 0.047, 0.058], join([
  cylinder(29, 8, [5, stopPanelY - 19, 19], "y"),
  cylinder(12.25, 20, [5, stopPanelY - 8, 19], "y"),
]))
const stopBody = paint([0.09, 0.095, 0.11], block([55, 51, 70], [5, stopPanelY + 28.5, 19]))

const clamps = paint(frame, cut(
  join(thermalWireExits.map(([, y, z]) => block([8, 9, 6], [48, y, z]))),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 1.2 : 1.8, 10, [48, y, z], "x")),
))
const saddleRails = paint(plastic, join([
  block([4, 64, 4], [48, 0, -10.5]),
  ...[-17, 39].flatMap(y => [
    block([34, 8, 5], [54, y, -12.5]),
    block([5, 8, 18], [64, y, -18.5]),
  ]),
  ...thermalWireExits.map(([, y, z]) => block([4, 3.2, z + 7], [48, y, (z - 13) / 2])),
]))

const partition = paint(plastic, cut(block([3, 100, 55], [64, 24, 1]),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 2 : 3, 6, [64, y, z], "x"))))
const condensateTray = paint([0.18, 0.43, 0.53], cut(
  block([98, 92, 3], [115, 24, 18.9]),
  block([48, 48, 4], [112, 24, 18.9]),
  cylinder(3, 6, [159.5, -14, 18.9]),
))
const drain = paint([0.18, 0.43, 0.53], cut(
  cylinder(4.5, 17, [159.5, -14, 9]),
  cylinder(3, 20, [159.5, -14, 9]),
))

const sink = paint(aluminum, join([
  cut(block([80, 80, 5], [112, 24, 14.4]), cylinder(3.15, 50.5, [112, 45, 16], "x")),
  ...Array.from({ length: 20 }, (_, i) => block([0.9, 80, 21.05], [74 + i * 4, 24, 1.4])),
]))
const clampingHardware = paint([0.46, 0.49, 0.54], join([
  cut(block([54, 54, 4], [112, 24, 22.65]), cylinder(3.15, 50.5, [112, 9, 25.5], "x")),
  ...[89, 135].flatMap(x => [1, 47].flatMap(y => [
    cylinder(1.5, 15, [x, y, 18]),
    cylinder(3.3, 2, [x, y, 24.8]),
  ])),
]))

const guard = paint(frame, cut(
  block([88, 88, 47], [112, 24, -10.5]),
  block([84, 84, 49], [112, 24, -10.5]),
  ...Array.from({ length: 15 }, (_, i) => {
    const offset = 4.8 * (i - 7)
    // Louvred side openings run parallel to the heatsink channels.
    return block([3, 90, 14], [112 + offset, 24, 2])
  }),
  block([8, 5.5, 5.5], [69, -15, -15]),
))
const grilleZ = -39.2
const grille = paint([0.32, 0.36, 0.39], cut(join([
  cut(block([86, 86, 2], [112, 24, grilleZ]), cylinder(37.5, 4, [112, 24, grilleZ])),
  ...Array.from({ length: 16 }, (_, i) => {
    const dx = (i - 7.5) * 4.5
    const span = 2 * Math.sqrt(38.5 ** 2 - dx ** 2)
    return block([1.35, span, 2], [112 + dx, 24, grilleZ])
  }),
  block([80, 2.5, 2], [112, 24, grilleZ]),
]), ...[76.25, 147.75].flatMap(x => [-11.75, 59.75].map(y => cylinder(2.2, 4, [x, y, grilleZ])))))

const moveThermalPart = (shape: JscadOperation): JscadOperation =>
  ({ type: "translate", vector: [15, 0, 0], shape })

export const enclosureParts = [
  { name: "ENCLOSURE_TRAY", displayName: "Insulating electronics tray · 117 × 86 × 49.1 mm", model: tray },
  { name: "USB_BEZELS", displayName: "Two removable USB shell-support bezels", model: bezels },
  { name: "ENCLOSURE_LID", displayName: "3 mm tool-fastened lid with three light-pipe openings", model: lid },
  { name: "STOP_PANEL", displayName: "Insulating Albright ED125A-27 STOP enclosure envelope", model: stopPanel },
  { name: "STOP_HEAD", displayName: "Ø58 mm red STOP mushroom envelope", model: stopHead },
  { name: "STOP_CONTACTS", displayName: "Albright ED125A-27 contact and terminal envelope", model: stopBody },
  { name: "CABLE_CLAMPS", displayName: "Five harness strain-relief saddles", model: moveThermalPart(clamps) },
  { name: "SADDLE_RAILS", displayName: "Chassis rails and strain-relief saddle anchors", model: moveThermalPart(saddleRails) },
  { name: "DRIP_PARTITION", displayName: "3 mm insulating drip partition with sealed harness passages", model: moveThermalPart(partition) },
  { name: "CONDENSATE_TRAY", displayName: "Cold-side drip tray with Ø6 mm drain", model: moveThermalPart(condensateTray) },
  { name: "CONDENSATE_DRAIN", displayName: "Ø6 mm condensate drain spigot", model: moveThermalPart(drain) },
  { name: "HOT_HEATSINK", displayName: "80 × 80 × 26 mm parametric fin and hot-spreader envelope", model: moveThermalPart(sink) },
  { name: "TEC_CLAMP", displayName: "54 × 54 mm cold spreader and four clamp positions", model: moveThermalPart(clampingHardware) },
  { name: "HOT_SIDE_GUARD", displayName: "Ventilated hot-side chassis guard", model: moveThermalPart(guard) },
  { name: "FAN_GRILLE", displayName: "80 mm fan finger grille with 71.5 mm mounting centers", model: moveThermalPart(grille) },
] as const
