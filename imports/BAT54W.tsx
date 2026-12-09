import type { DiodeProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["cathode","neg"],
  pin2: ["anode","pos"]
} as const

export const BAT54W = (props: DiodeProps) => {
  const { name = "D1", ...restProps } = props

  return (
    <diode
      name={name}
      pinLabels={pinLabels}
      supplierPartNumbers={{
  "jlcpcb": [
    "C7502705"
  ]
}}
      manufacturerPartNumber="BAT54W"
      footprint="diode_p3.2702mm_pw0.91mm_ph1.22mm_rounded0_cyw4.6802mm_cyh2.1mm_cathodepin1"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C7502705.obj?uuid=4d7f235d12124480ae44c354a7fd93dd",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C7502705.step?uuid=4d7f235d12124480ae44c354a7fd93dd",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 0.000012699999956566899, y: 0, z: 0.025856 },
      }}
      {...restProps}
    />
  )
}