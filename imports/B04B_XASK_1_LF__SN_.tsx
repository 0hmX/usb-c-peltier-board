import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"],
  pin3: ["pin3"],
  pin4: ["pin4"]
} as const

export const B04B_XASK_1_LF__SN_ = (props: ChipProps<typeof pinLabels>) => {
  return (
    <connector
      pinLabels={pinLabels}
      supplierPartNumbers={{
  "jlcpcb": [
    "C264994"
  ]
}}
      manufacturerPartNumber="B04B-XASK-1(LF)(SN)"
      // JST XA top-entry body is 12.5 × 6.4 mm, centered on the contacts.
      footprint={<footprint insertionDirection="from_above">
        <platedhole portHints={["pin1"]} pcbY={0} pcbX={3.75} holeDiameter={0.9} shape="circle" outerDiameter={1.8} />
        <platedhole portHints={["pin2"]} pcbY={0} pcbX={1.25} holeDiameter={0.9} shape="circle" outerDiameter={1.8} />
        <platedhole portHints={["pin3"]} pcbY={0} pcbX={-1.25} holeDiameter={0.9} shape="circle" outerDiameter={1.8} />
        <platedhole portHints={["pin4"]} pcbY={0} pcbX={-3.75} holeDiameter={0.9} shape="circle" outerDiameter={1.8} />
        <silkscreenrect width={12.5} height={6.15} strokeWidth={0.18} />
        <silkscreencircle pcbX={5.35} pcbY={-1.95} radius={0.27} />
        <courtyardoutline outline={[
          { x: -6.5, y: -3.45 }, { x: 6.5, y: -3.45 }, { x: 6.5, y: 3.45 },
          { x: -6.5, y: 3.45 }, { x: -6.5, y: -3.45 },
        ]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C264994.obj?uuid=5c251d58139b4967af33c117492bb840",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C264994.step?uuid=5c251d58139b4967af33c117492bb840",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 3.7500126999999566, y: 0, z: -0.000006999999999646178 },
      }}
      {...props}
    />
  )
}