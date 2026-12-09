import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"]
} as const

export const B2B_XH_A_LF__SN_ = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      supplierPartNumbers={{
  "jlcpcb": [
    "C158012"
  ]
}}
      manufacturerPartNumber="B2B-XH-A(LF)(SN)"
      footprint="pinrow2_nosquareplating_p2.5mm_od1.7mm_pin1location(rightside,top)"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C158012.obj?uuid=417e395cbf3443fdb9642576696e80a3",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C158012.step?uuid=417e395cbf3443fdb9642576696e80a3",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 1.2499999999997726, y: 2.72549270000003, z: -1.800005 },
      }}
      {...props}
    />
  )
}