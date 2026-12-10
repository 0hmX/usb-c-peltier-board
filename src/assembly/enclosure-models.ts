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
export const stopPowerGland: Point3 = [42.5, stopPanelY + 56, 12]
export const stopAuxGland: Point3 = [42.5, stopPanelY + 56, 31]
export const moduleCenter: Point3 = [112, 24, 18.8]
export const fanPosition: Point3 = [112, 24, -24.25]
export const thermalWireExits: Point3[] = [[38, 20, 16], [38, 25, 16], [38, 11, 14], [38, -6.75, 14], [38, -28, 22]]
export const interlockExits: Point3[] = [[-14.5, -43, 15], [-5, -43, 15], [16, -43, 21]]
const usbFaces = [connectorPlacements.J_USB, connectorPlacements.J_PROGRAM]
  .map(placement => connectorPoint(placement, usbFaceLocal))
const centerX = -1.5
const floorZ = -12.1
const lidZ = 37
const lidScrews = [-41.6, 38.6].flatMap(x => [-39, 39].map(y => [x, y] as const))
const stopCoverScrews = [-29, 39].flatMap(x => [-20, 58].map(z => [x, z] as const))
const vents = [-28, -16, -4, 8, 20, 30]
const ventHoods = [-1, 1].map(side => {
  const y = side * 46
  const z = side < 0 ? 1 : 25
  return cut(block([70, 8, 11], [0, y, z]),
    block([66, 6, 10], [0, y, z - 1.5]),
    block([66, 2, 5], [0, side * 42.5, z]))
})

const tray = paint(plastic, cut(
  join([
    cut(block([87, 86, 49.1], [centerX, 0, 11.85]), block([82, 81, 49.3], [centerX, 0, 13.85])),
    ...lidScrews.map(([x, y]) => cylinder(3.4, 46.6, [x, y, 13.25])),
    ...ventHoods,
  ]),
  ...usbFaces.map(([, y, z]) => block([8, 13.6, 9], [-42, y, z])),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 2.3 : 3, 8, [39.6, y, z], "x")),
  ...interlockExits.map(([x, y, z], i) => cylinder(i === 2 ? 4 : 3, 10, [x, y, z], "y")),
  ...[-1, 1].flatMap(side => vents.map(x => block([7, 4, 3], [x, side * 42, side < 0 ? 1 : 25]))),
  ...lidScrews.map(([x, y]) => cylinder(2, 6.5, [x, y, 34.2])),
  ...boardMounts.map(([x, y]) => cylinder(1.7, 6, [x, y, floorZ])),
))

const bezels = paint(frame, join(usbFaces.map(([x, y, z]) =>
  cut(block([3, 18, 12], [x - 1.5, y, z]),
    block([6, 11, 6], [x - 1.5, y, z]),
    block([1.2, 12.4, 7.2], [x - 2.7, y, z])))))

const lid = paint(frame, cut(block([87, 86, 3], [centerX, 0, lidZ + 0.9]),
  ...lidScrews.map(([x, y]) => cylinder(1.6, 5, [x, y, lidZ])),
  ...[23, 26.5, 30].map(x => cylinder(0.9, 5, [x, -16, lidZ]))))

// Separate enclosure keeps the M8 power terminals clear of the PCB and USB plugs.
const stopPanel = paint(plastic, cut(
  join([
    cut(block([75, 70, 85], [5, stopPanelY + 34, 19]), block([69, 69, 79], [5, stopPanelY + 36.5, 19])),
    ...stopCoverScrews.map(([x, z]) => cylinder(3.2, 8, [x, stopPanelY + 65, z], "y")),
  ]),
  cylinder(12.5, 8, [5, stopPanelY, 19], "y"),
  ...[-19, 29].map(x => cylinder(2.75, 8, [x, stopPanelY, 19], "y")),
  cylinder(5, 8, stopPowerGland, "x"),
  cylinder(3, 8, stopAuxGland, "x"),
  ...stopCoverScrews.map(([x, z]) => cylinder(1.3, 7, [x, stopPanelY + 67, z], "y")),
))
const rearCover = paint(frame, cut(
  block([75, 3, 85], [5, stopPanelY + 70.5, 19]),
  ...stopCoverScrews.map(([x, z]) => cylinder(1.6, 6, [x, stopPanelY + 70.5, z], "y")),
))
const stopHead = paint([0.79, 0.047, 0.058], join([
  cylinder(29, 8, [5, stopPanelY - 19, 19], "y"),
  cylinder(12.25, 20, [5, stopPanelY - 8, 19], "y"),
]))
const stopBody = paint([0.09, 0.095, 0.11], block([55, 51, 70], [5, stopPanelY + 28.5, 19]))

const clamps = paint(frame, cut(
  join([
    ...thermalWireExits.map(([, y, z]) => block([8, 9, 6], [48, y, z])),
    ...interlockExits.map(([x, , z]) => block([9, 6, 8], [x, -48, z])),
  ]),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 1.2 : 1.8, 10, [48, y, z], "x")),
  ...interlockExits.map(([x, , z], i) => cylinder(i === 2 ? 2.5 : 1.8, 8, [x, -48, z], "y")),
))
const saddleRails = paint(plastic, join([
  block([4, 64, 4], [48, 0, -10.5]),
  ...[-17, 39].flatMap(y => [
    block([34, 8, 5], [54, y, -12.5]),
    block([5, 8, 18], [64, y, -18.5]),
  ]),
  ...thermalWireExits.map(([, y, z]) => block([4, 3.2, z + 7], [48, y, (z - 13) / 2])),
  ...interlockExits.map(([x, , z]) => block([4, 4, z + 7], [x, -48, (z - 13) / 2])),
]))

const partition = paint(plastic, cut(block([3, 100, 55], [64, 24, 1]),
  ...thermalWireExits.map(([, y, z], i) => cylinder(i < 2 ? 2 : 3, 6, [64, y, z], "x"))))
const drainX = 159.5, drainY = -14
const dripCorners = [[66, -22], [164, -22], [164, 70], [66, 70]] as const
const floorPoint = (x: number, y: number, top: number) =>
  block([0.06, 0.06, top - 17.4], [x, y, (top + 17.4) / 2])
const dripFloor = dripCorners.map(([x, y], i): JscadOperation => {
  const [nextX, nextY] = dripCorners[(i + 1) % dripCorners.length]!
  return { type: "hull", shapes: [
    floorPoint(x, y, 20.4), floorPoint(nextX, nextY, 20.4), floorPoint(drainX, drainY, 18.7),
  ] }
})
const condensateTray = paint([0.18, 0.43, 0.53], cut(
  join([
    ...dripFloor,
    cut(block([98, 92, 7], [115, 24, 21]), block([94, 88, 8], [115, 24, 21])),
    cut(block([61, 61, 5], [112, 24, 22]), block([55, 55, 6], [112, 24, 22])),
  ]),
  block([48, 48, 12], [112, 24, 21]),
  cylinder(3, 11, [drainX, drainY, 19]),
))
const drain = paint([0.18, 0.43, 0.53], cut(
  cylinder(4.5, 17, [drainX, drainY, 9.5]),
  cylinder(3, 20, [drainX, drainY, 9.5]),
))

const sink = paint(aluminum, join([
  block([84.5, 84.5, 5], [112, 24, 14.4]),
  ...Array.from({ length: 20 }, (_, i) => block([0.9, 84.5, 19.6], [74 + i * 4, 24, 2.2])),
]))
const hotProbeRetainer = paint(aluminum, cut(
  block([45, 8, 7.2], [112, 47.6, 19.8]), cylinder(3.15, 46, [112, 47.6, 19.8], "x"),
))
const thermalRetainers = paint(frame, join([
  cut(block([24, 11, 4.5], [105, -9, 19.15]), block([22, 8.4, 4.1], [105, -9, 18.4])),
  cut(block([12, 8, 4.5], [123, -9, 19.15]), cylinder(1.8, 13, [123, -9, 17.2], "x")),
  cut(block([12, 13, 3], [142, -9, 18.4]), cylinder(1.7, 4, [142, -9, 18.4])),
]))
const fanAdapter = paint(frame, cut(
  block([86, 86, 3.9], [112, 24, -9.55]), cylinder(35.5, 6, [112, 24, -9.55]),
  ...[30.75, 35.75].flatMap(spacing => [-1, 1].flatMap(x => [-1, 1].map(y =>
    cylinder(2.2, 6, [112 + x * spacing, 24 + y * spacing, -9.55])))),
))
const clampingHardware = paint([0.46, 0.49, 0.54], join([
  cut(join([block([54, 54, 4], [112, 24, 22.65]),
    block([54, 9, 4.3], [112, 9, 26.75])]), cylinder(3.15, 55, [112, 9, 25.5], "x")),
  ...[89, 135].flatMap(x => [1, 47].flatMap(y => [
    cylinder(1.5, 15, [x, y, 18]),
    cylinder(3.3, 2, [x, y, 24.8]),
  ])),
]))

const guard = paint(frame, cut(
  block([92, 92, 60], [112, 24, -12.7]),
  block([88, 88, 62], [112, 24, -12.7]),
  ...Array.from({ length: 15 }, (_, i) => {
    const offset = 4.8 * (i - 7)
    // Louvred side openings run parallel to the heatsink channels.
    return block([3, 94, 14], [112 + offset, 24, 2])
  }),
  block([8, 5.5, 5.5], [69, -15, -15]),
))
const grilleZ = -43.7
const grille = paint([0.32, 0.36, 0.39], cut(join([
  cut(block([86, 86, 2], [112, 24, grilleZ]), cylinder(37.5, 4, [112, 24, grilleZ])),
  ...Array.from({ length: 16 }, (_, i) => {
    const dx = (i - 7.5) * 4.5
    const span = 2 * Math.sqrt(38.5 ** 2 - dx ** 2)
    return block([1.35, span, 2], [112 + dx, 24, grilleZ])
  }),
  block([80, 2.5, 2], [112, 24, grilleZ]),
]), ...[76.25, 147.75].flatMap(x => [-11.75, 59.75].map(y => cylinder(2.2, 4, [x, y, grilleZ])))))

export const enclosureParts = [
  { name: "ENCLOSURE_TRAY", displayName: "Insulating electronics tray · 87 × 86 × 49.1 mm", model: tray },
  { name: "USB_BEZELS", displayName: "Two removable USB shell-support bezels", model: bezels },
  { name: "ENCLOSURE_LID", displayName: "3 mm tool-fastened lid with three light-pipe openings", model: lid },
  { name: "STOP_PANEL", displayName: "Insulating Albright ED125A-27 STOP enclosure envelope", model: stopPanel },
  { name: "STOP_REAR_COVER", displayName: "Tool-removable STOP terminal cover", model: rearCover },
  { name: "STOP_HEAD", displayName: "Ø58 mm red STOP mushroom envelope", model: stopHead },
  { name: "STOP_CONTACTS", displayName: "Albright ED125A-27 contact and terminal envelope", model: stopBody },
  { name: "CABLE_CLAMPS", displayName: "Thermal and interlock harness strain-relief saddles", model: clamps },
  { name: "SADDLE_RAILS", displayName: "Chassis rails and strain-relief saddle anchors", model: saddleRails },
  { name: "DRIP_PARTITION", displayName: "3 mm insulating drip partition with sealed harness passages", model: partition },
  { name: "CONDENSATE_TRAY", displayName: "Cold-side drip tray with Ø6 mm drain", model: condensateTray },
  { name: "CONDENSATE_DRAIN", displayName: "Ø6 mm condensate drain spigot", model: drain },
  { name: "HOT_HEATSINK", displayName: "ATS-61800W-C2-R0 84.5 × 84.5 × 24.5 mm fin envelope and retained hot spreader", model: sink },
  { name: "HOT_PROBE_RETAINER", displayName: "Enclosed hot probe bore on the spreader", model: hotProbeRetainer },
  { name: "THERMAL_LINK_RETAINERS", displayName: "HKW9700 and Y2F clamps and 67L070 bolt tab", model: thermalRetainers },
  { name: "TEC_CLAMP", displayName: "54 × 54 mm cold spreader and four clamp positions", model: clampingHardware },
  { name: "HOT_SIDE_GUARD", displayName: "Ventilated hot-side chassis guard", model: guard },
  { name: "FAN_ADAPTER", displayName: "80 mm fan adapter for 61.5 mm heatsink mounting centres", model: fanAdapter },
  { name: "FAN_GRILLE", displayName: "80 mm fan finger grille with 71.5 mm mounting centers", model: grille },
] as const
