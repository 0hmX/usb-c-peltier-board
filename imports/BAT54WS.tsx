import type { DiodeProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["cathode","neg"],
  pin2: ["anode","pos"]
} as const

export const BAT54WS = (props: DiodeProps) => {
  const { name = "D1", ...restProps } = props

  return (
    <diode
      name={name}
      pinLabels={pinLabels}
      supplierPartNumbers={{ jlcpcb: ["C438012"] }}
      manufacturerPartNumber="BAT54WS"
      footprint="diode_p2.5999mm_pw1mm_ph0.75mm_rounded0_cyw4.0999mm_cyh1.8mm_cathodepin1"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C438012.obj?uuid=4c26f4c70490417c892fa024a4a58f93",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C438012.step?uuid=4c26f4c70490417c892fa024a4a58f93",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0, y: 0.000012699999842880061, z: -0.7 },
      }}
      {...restProps}
    />
  )
}