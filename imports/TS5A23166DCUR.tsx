import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["NO1"],
  pin2: ["COM1"],
  pin3: ["IN2"],
  pin4: ["GND"],
  pin5: ["NO2"],
  pin6: ["COM2"],
  pin7: ["IN1"],
  pin8: ["V_POS"],
} as const

const pinAttributes = {
  pin4: { requiresGround: true },
} as const

export const TS5A23166DCUR = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      pinAttributes={pinAttributes}
      supplierPartNumbers={{ jlcpcb: ["C49148"] }}
      manufacturerPartNumber="TS5A23166DCUR"
      footprint="dfn8_p0.508mm_w3.8001mm_pw0.25mm_pl0.7mm_pin1location(leftside,bottom)_nosilkscreen"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C49148.obj?uuid=49b0213b4b994294a133f584e9799a83",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C49148.step?uuid=49b0213b4b994294a133f584e9799a83",
        pcbRotationOffset: 270,
        modelOriginPosition: { x: 0.00011430000006384944, y: 0.00012700000002041634, z: 0.000795 },
      }}
      {...props}
    />
  )
}
