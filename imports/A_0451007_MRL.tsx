import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"]
} as const

export const A_0451007_MRL = (props: ChipProps<typeof pinLabels>) => {
  return (
    <fuse currentRating="7A" voltageRating="125V"
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":-0.2,"y":0},{"x":0.2,"y":0}]} strokeColor="#880000" />
          <port name="pin1" pinNumber={1} aliases={["1"]} direction="left" schX={-0.4} schY={0} schStemLength={0.2} />
          <port name="pin2" pinNumber={2} aliases={["2"]} direction="right" schX={0.4} schY={0} schStemLength={0.2} />
          <schematicrect schX={0} schY={0} width={0.4} height={0.16} strokeWidth={0.02} color="#A00000" />
          <schematictext schX={0} schY={0.28} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C99548"
  ]
}}
      manufacturerPartNumber="0451007.MRL"
      footprint="smdpads2_p4.6599mm_pw2.91mm_ph2.9052mm_cyw8.0699mm_cyh3.4052mm"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C99548.obj?uuid=7fd7f90ca3ad4eb69fac3d6fa5526814",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C99548.step?uuid=7fd7f90ca3ad4eb69fac3d6fa5526814",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0.000012699999956566899, y: -0.000012700000070253736, z: -1.35 },
      }}
      {...props}
    />
  )
}