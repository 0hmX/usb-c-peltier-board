import { Fragment } from "react"

type Label = readonly [text: string, x: number, y: number, rotation?: number]

// Only these hand-placed labels print. Dense footprints are identified in the assembly drawings.
const top = [
  // Debug pads and operator labels.
  ["BOOT", 9.05, -32.85],
  ["BOOTSEL", -3, -32.6],
  ["RST", 8.65, -29.85],
  ["DIO", 4, -29.7],
  ["CLK", -0.05, -30.25],
  ["GND", 12.5, -28.5, 90],
  ["5V", -22.3, -20.5],
  ["3V3", -7.85, -19.95],
  ["SDA", -10.4, -12.95],
  ["SCL", -10.25, -5.85],
  ["PWR", 22.1, -13.2],
  ["RUN", 26.6, -13.95],
  ["FLT", 31.35, -14.2],
  ["TEC A", 4.5, 32.35],
  ["TEC B", 21.65, 32.1],
  ["DISCONNECT USB BEFORE WIRING", -13, 35.1],
  ["HOT SURFACES", -16, 30.7],
  ["HOT", 29, 16.5],
  ["COLD", 22.7, 3.4, 90],
  ["4 NC", 22.4, -0.3],
  ["1 3V3", 28.1, 2],
  ["2 DATA", 28.1, 4.1],
  ["3 GND", 28.1, 6.2],
  ["1 3V3", 28.5, 18.75],
  ["2 DATA", 28.5, 21],
  ["3 GND", 28.5, 23.25],
  ["FAN", -21.25, -23.55],
  ["1", -29.4, -25.2],
  ["PD", -33.5, 17.35],
  ["PROG", -33, -12.4],
  // Board bring-up and rework references.
  ["U_MCU", 6.5, -21],
  ["Q_INPUT", -17.25, 20.25],
  ["Q_REVERSE", -13, 11.5, 90],
  ["L_OUT", 0, 30.15],
  ["F_USB", -38.25, 22.65, 90],
  ["U_AUX", -24.5, -9, 90],
  ["U_FAN", -29, -2.8],
  ["U_PD", -23.5, 22.5],
  ["R_COMP", 11.5, 20.8],
  ["C_FAN_IN", -37.1, -0.3, 90],
  ["C_V_ADC", 17.5, -16.5],
] as const satisfies readonly Label[]

const bottom = [
  ["Q_TEC_A_LOW", 7, 34.3],
  ["D_FUSED_TVS", -37.15, 10, 90],
  ["U_PROGRAM_OVP", -25.4, -9.8, 90],
  ["Q_TEC_B_LOW", 16.6, 23.3, 90],
  ["D_VBUS_TVS", -25.25, 33.2],
  ["Q_TEC_B_HIGH", 17.6, 13.9],
  ["F_FAN", -17.3, -26.7],
] as const satisfies readonly Label[]

export function BoardLegend() {
  function labels(entries: readonly Label[], layer: "top" | "bottom") {
    return entries.map(([text, x, y, rotation = 0]) =>
      <Fragment key={`${text}/${x}/${y}`}>
        <silkscreentext text={text} layer={layer} pcbX={x} pcbY={y} pcbRotation={rotation} fontSize={1.8} anchorAlignment="center" />
      </Fragment>)
  }
  return <group name="BOARD_LEGEND">
    {labels(top, "top")}
    {labels(bottom, "bottom")}
  </group>
}
