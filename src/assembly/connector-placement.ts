// Shared by the real PCB and its native CAD-only accessories. Millimetres / degrees.
export const connectorPlacements = {
  J_USB: { pcbX: -33, pcbY: 10, pcbRotation: 270 },
  J_PROGRAM: { pcbX: -33, pcbY: -20, pcbRotation: 270 },
  J_TEC: { pcbX: 27.5, pcbY: 23, pcbRotation: 270 },
  J_HOT_SENSOR: { pcbX: 29.05, pcbY: 11, pcbRotation: 270 },
  J_COLD_SENSOR: { pcbX: 28.8, pcbY: -6.75, pcbRotation: 90 },
  J_FAN: { pcbX: 26.8, pcbY: -25, pcbRotation: 180 },
} as const

export type Point3 = [number, number, number]
export type ConnectorPlacement = { pcbX: number; pcbY: number; pcbRotation: number }

export function connectorPoint(placement: ConnectorPlacement, local: readonly [number, number, number]): Point3 {
  const angle = placement.pcbRotation * Math.PI / 180
  return [placement.pcbX + Math.cos(angle) * local[0] - Math.sin(angle) * local[1],
    placement.pcbY + Math.sin(angle) * local[0] + Math.cos(angle) * local[1], local[2]]
}

// The USB face offset is the insertion centre inferred from the exact C7095263
// imported footprint, relative to its authored placement anchor (not its pad bounds).
// The renderer's outline-based insertion inference can vary with silkscreen.
export const usbFaceLocal: Point3 = [0, -7.237483112, 2.5]
// Z coordinates approximate the vertical cable exits above the mating housings.
export const tecPinLocal = { pin1: [-2.499995, 0, 12], pin2: [2.499995, 0, 12] } as const
export const sensorPinLocal = {
  J_HOT_SENSOR: { pin1: [1.999996, -0.550037, 9], pin2: [0, -0.550037, 9], pin3: [-1.999996, -0.550037, 9] },
  J_COLD_SENSOR: { pin1: [-3.750056, 0, 10], pin2: [-1.249934, 0, 10], pin3: [1.249934, 0, 10] },
} as const
// Exact C240840 contacts/locator. Mating/contact Z is illustrative.
export const fanPinLocal = { pin1: [3.81, 0.98001455, 6.8], pin2: [1.27, 0.98001455, 6.8],
  pin3: [-1.27, 0.98001455, 6.8], pin4: [-3.81, 0.98001455, 6.8] } as const
export const fanLocatorLocal = [-1.27, -1.18000145, 0] as const
