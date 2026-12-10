import type { JscadOperation } from "jscad-planner"
import { boardMounts } from "../board/board-outline"
import { connectorPlacements, connectorPoint, usbFaceLocal, type Point3 } from "./connector-placement"
import { cuboid } from "./models/cuboid"
import { union } from "./models/union"
import { colored } from "./models/colored"
import { cut } from "./models/cut"
import { cylinder } from "./models/cylinder"
import { floorPoint } from "./models/floor-point"

const plastic: Point3 = [0.17, 0.23, 0.29]
const frame: Point3 = [0.26, 0.35, 0.42]
const aluminum: Point3 = [0.67, 0.72, 0.76]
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
  return cut(cuboid([70, 8, 11], [0, y, z]),
    cuboid([66, 6, 10], [0, y, z - 1.5]),
    cuboid([66, 2, 5], [0, side * 42.5, z]))
})

const tray = colored(plastic, cut(
  union([
    cut(cuboid([87, 86, 49.1], [centerX, 0, 11.85]), cuboid([82, 81, 49.3], [centerX, 0, 13.85])),
    ...lidScrews.map(([x, y]) => cylinder({ radius: 3.4, height: 46.6, center: [x, y, 13.25] })),
    ...ventHoods,
  ]),
  ...usbFaces.map(([, y, z]) => cuboid([8, 13.6, 9], [-42, y, z])),
  ...thermalWireExits.map(([, y, z], i) => cylinder({ radius: i < 2 ? 2.3 : 3, height: 8, center: [39.6, y, z], axis: "x" })),
  ...interlockExits.map(([x, y, z], i) => cylinder({ radius: i === 2 ? 4 : 3, height: 10, center: [x, y, z], axis: "y" })),
  ...[-1, 1].flatMap(side => vents.map(x => cuboid([7, 4, 3], [x, side * 42, side < 0 ? 1 : 25]))),
  ...lidScrews.map(([x, y]) => cylinder({ radius: 2, height: 6.5, center: [x, y, 34.2] })),
  ...boardMounts.map(([x, y]) => cylinder({ radius: 1.7, height: 6, center: [x, y, floorZ] })),
))

const bezels = colored(frame, union(usbFaces.map(([x, y, z]) =>
  cut(cuboid([3, 18, 12], [x - 1.5, y, z]),
    cuboid([6, 11, 6], [x - 1.5, y, z]),
    cuboid([1.2, 12.4, 7.2], [x - 2.7, y, z])))))

const lid = colored(frame, cut(cuboid([87, 86, 3], [centerX, 0, lidZ + 0.9]),
  ...lidScrews.map(([x, y]) => cylinder({ radius: 1.6, height: 5, center: [x, y, lidZ] })),
  ...[23, 26.5, 30].map(x => cylinder({ radius: 0.9, height: 5, center: [x, -16, lidZ] }))))

// Separate enclosure keeps the M8 power terminals clear of the PCB and USB plugs.
const stopPanel = colored(plastic, cut(
  union([
    cut(cuboid([75, 70, 85], [5, stopPanelY + 34, 19]), cuboid([69, 69, 79], [5, stopPanelY + 36.5, 19])),
    ...stopCoverScrews.map(([x, z]) => cylinder({ radius: 3.2, height: 8, center: [x, stopPanelY + 65, z], axis: "y" })),
  ]),
  cylinder({ radius: 12.5, height: 8, center: [5, stopPanelY, 19], axis: "y" }),
  ...[-19, 29].map(x => cylinder({ radius: 2.75, height: 8, center: [x, stopPanelY, 19], axis: "y" })),
  cylinder({ radius: 5, height: 8, center: stopPowerGland, axis: "x" }),
  cylinder({ radius: 3, height: 8, center: stopAuxGland, axis: "x" }),
  ...stopCoverScrews.map(([x, z]) => cylinder({ radius: 1.3, height: 7, center: [x, stopPanelY + 67, z], axis: "y" })),
))
const rearCover = colored(frame, cut(
  cuboid([75, 3, 85], [5, stopPanelY + 70.5, 19]),
  ...stopCoverScrews.map(([x, z]) => cylinder({ radius: 1.6, height: 6, center: [x, stopPanelY + 70.5, z], axis: "y" })),
))
const stopHead = colored([0.79, 0.047, 0.058], union([
  cylinder({ radius: 29, height: 8, center: [5, stopPanelY - 19, 19], axis: "y" }),
  cylinder({ radius: 12.25, height: 20, center: [5, stopPanelY - 8, 19], axis: "y" }),
]))
const stopBody = colored([0.09, 0.095, 0.11], cuboid([55, 51, 70], [5, stopPanelY + 28.5, 19]))

const clamps = colored(frame, cut(
  union([
    ...thermalWireExits.map(([, y, z]) => cuboid([8, 9, 6], [48, y, z])),
    ...interlockExits.map(([x, , z]) => cuboid([9, 6, 8], [x, -48, z])),
  ]),
  ...thermalWireExits.map(([, y, z], i) => cylinder({ radius: i < 2 ? 1.2 : 1.8, height: 10, center: [48, y, z], axis: "x" })),
  ...interlockExits.map(([x, , z], i) => cylinder({ radius: i === 2 ? 2.5 : 1.8, height: 8, center: [x, -48, z], axis: "y" })),
))
const saddleRails = colored(plastic, union([
  cuboid([4, 64, 4], [48, 0, -10.5]),
  ...[-17, 39].flatMap(y => [
    cuboid([34, 8, 5], [54, y, -12.5]),
    cuboid([5, 8, 18], [64, y, -18.5]),
  ]),
  ...thermalWireExits.map(([, y, z]) => cuboid([4, 3.2, z + 7], [48, y, (z - 13) / 2])),
  ...interlockExits.map(([x, , z]) => cuboid([4, 4, z + 7], [x, -48, (z - 13) / 2])),
]))

const partition = colored(plastic, cut(cuboid([3, 100, 55], [64, 24, 1]),
  ...thermalWireExits.map(([, y, z], i) => cylinder({ radius: i < 2 ? 2 : 3, height: 6, center: [64, y, z], axis: "x" }))))
const drainX = 159.5, drainY = -14
const dripCorners = [[66, -22], [164, -22], [164, 70], [66, 70]] as const
const dripFloor = dripCorners.map(([x, y], i): JscadOperation => {
  const [nextX, nextY] = dripCorners[(i + 1) % dripCorners.length]!
  return { type: "hull", shapes: [
    floorPoint({ x, y, top: 20.4 }), floorPoint({ x: nextX, y: nextY, top: 20.4 }), floorPoint({ x: drainX, y: drainY, top: 18.7 }),
  ] }
})
const condensateTray = colored([0.18, 0.43, 0.53], cut(
  union([
    ...dripFloor,
    cut(cuboid([98, 92, 7], [115, 24, 21]), cuboid([94, 88, 8], [115, 24, 21])),
    cut(cuboid([61, 61, 5], [112, 24, 22]), cuboid([55, 55, 6], [112, 24, 22])),
  ]),
  cuboid([48, 48, 12], [112, 24, 21]),
  cylinder({ radius: 3, height: 11, center: [drainX, drainY, 19] }),
))
const drain = colored([0.18, 0.43, 0.53], cut(
  cylinder({ radius: 4.5, height: 17, center: [drainX, drainY, 9.5] }),
  cylinder({ radius: 3, height: 20, center: [drainX, drainY, 9.5] }),
))

const sink = colored(aluminum, union([
  cuboid([84.5, 84.5, 5], [112, 24, 14.4]),
  ...Array.from({ length: 20 }, (_, i) => cuboid([0.9, 84.5, 19.6], [74 + i * 4, 24, 2.2])),
]))
const hotProbeRetainer = colored(aluminum, cut(
  cuboid([45, 8, 7.2], [112, 47.6, 19.8]), cylinder({ radius: 3.15, height: 46, center: [112, 47.6, 19.8], axis: "x" }),
))
const thermalRetainers = colored(frame, union([
  cut(cuboid([24, 11, 4.5], [105, -9, 19.15]), cuboid([22, 8.4, 4.1], [105, -9, 18.4])),
  cut(cuboid([12, 8, 4.5], [123, -9, 19.15]), cylinder({ radius: 1.8, height: 13, center: [123, -9, 17.2], axis: "x" })),
  cut(cuboid([12, 13, 3], [142, -9, 18.4]), cylinder({ radius: 1.7, height: 4, center: [142, -9, 18.4] })),
]))
const fanAdapter = colored(frame, cut(
  cuboid([86, 86, 3.9], [112, 24, -9.55]), cylinder({ radius: 35.5, height: 6, center: [112, 24, -9.55] }),
  ...[30.75, 35.75].flatMap(spacing => [-1, 1].flatMap(x => [-1, 1].map(y =>
    cylinder({ radius: 2.2, height: 6, center: [112 + x * spacing, 24 + y * spacing, -9.55] })))),
))
const clampingHardware = colored([0.46, 0.49, 0.54], union([
  cut(union([cuboid([54, 54, 4], [112, 24, 22.65]),
    cuboid([54, 9, 4.3], [112, 9, 26.75])]), cylinder({ radius: 3.15, height: 55, center: [112, 9, 25.5], axis: "x" })),
  ...[89, 135].flatMap(x => [1, 47].flatMap(y => [
    cylinder({ radius: 1.5, height: 15, center: [x, y, 18] }),
    cylinder({ radius: 3.3, height: 2, center: [x, y, 24.8] }),
  ])),
]))

const guard = colored(frame, cut(
  cuboid([92, 92, 60], [112, 24, -12.7]),
  cuboid([88, 88, 62], [112, 24, -12.7]),
  ...Array.from({ length: 15 }, (_, i) => {
    const offset = 4.8 * (i - 7)
    // Louvred side openings run parallel to the heatsink channels.
    return cuboid([3, 94, 14], [112 + offset, 24, 2])
  }),
  cuboid([8, 5.5, 5.5], [69, -15, -15]),
))
const grilleZ = -43.7
const grille = colored([0.32, 0.36, 0.39], cut(union([
  cut(cuboid([86, 86, 2], [112, 24, grilleZ]), cylinder({ radius: 37.5, height: 4, center: [112, 24, grilleZ] })),
  ...Array.from({ length: 16 }, (_, i) => {
    const dx = (i - 7.5) * 4.5
    const span = 2 * Math.sqrt(38.5 ** 2 - dx ** 2)
    return cuboid([1.35, span, 2], [112 + dx, 24, grilleZ])
  }),
  cuboid([80, 2.5, 2], [112, 24, grilleZ]),
]), ...[76.25, 147.75].flatMap(x => [-11.75, 59.75].map(y => cylinder({ radius: 2.2, height: 4, center: [x, y, grilleZ] })))))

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
