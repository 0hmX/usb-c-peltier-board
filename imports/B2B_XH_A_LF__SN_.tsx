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
      footprint={<footprint insertionDirection="from_above">
        <platedhole portHints={["pin1"]} pcbX={1.25} pcbY={0}
          shape="pill" rectPad outerWidth={1.7} outerHeight={1.7} holeWidth={1} holeHeight={1} />
        <platedhole portHints={["pin2"]} pcbX={-1.25} pcbY={0}
          shape="circle" outerDiameter={1.7} holeDiameter={1} />
        {/* JST B2B-XH-A: the pin row is 2.35 mm from the latch side. */}
        <silkscreenrect pcbX={0} pcbY={0.525} width={7.4} height={5.75} strokeWidth={0.18} />
        <silkscreencircle pcbX={4.3} pcbY={0} radius={0.18} strokeWidth={0.18} />
        <courtyardrect pcbX={0} pcbY={0.525} width={7.9} height={6.25} />
      </footprint>}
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