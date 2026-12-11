import type { PushButtonProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"]
} as const

export const RecoverySwitch = (props: PushButtonProps<typeof pinLabels>) => {
  const { name = "SW1", ...restProps } = props

  return (
    <pushbutton
      name={name}
      pinLabels={pinLabels}
      supplierPartNumbers={{ jlcpcb: ["C2764561"] }}
      manufacturerPartNumber="TS-3025-B-C-A"
      footprint="smdpads2_p3.4mm_pw0.8mm_ph1.7mm_cyw4.7mm_cyh3mm"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C2764561.obj?uuid=8b5d5016883d44dbb87a6ad7c25b1bc7",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C2764561.step?uuid=8b5d5016883d44dbb87a6ad7c25b1bc7",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: -0.004958199999882229, y: 0.000012699999842880061, z: -1.2000009999999999 },
      }}
      {...restProps}
    />
  )
}