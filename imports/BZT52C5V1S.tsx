import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["K"],
  pin2: ["A"]
} as const

export const BZT52C5V1S = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":-0.1,"y":0},{"x":-0.2,"y":0}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.2,"y":0},{"x":0.1,"y":0}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.16,"y":0.16},{"x":-0.1,"y":0.12},{"x":-0.1,"y":-0.12},{"x":-0.04,"y":-0.16}]} strokeColor="#880000" />
          <schematicpath svgPath="M 0.1 0.14 L -0.1 0 L 0.1 -0.14 Z" strokeColor="#880000" />
          <port name="pin1" pinNumber={1} aliases={["K"]} direction="left" schX={-0.4} schY={0} schStemLength={0.2} />
          <port name="pin2" pinNumber={2} aliases={["A"]} direction="right" schX={0.4} schY={0} schStemLength={0.2} />
          <schematictext schX={0} schY={0.36} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C5365398"
  ]
}}
      manufacturerPartNumber="BZT52C5V1S"
      footprint="smdpads2_p2.1951mm_pw0.845mm_ph0.455mm_cyw3.5401mm_cyh1.78mm"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C5365398.obj?uuid=aeb26179156642faab7aca13e1aa900d",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C5365398.step?uuid=aeb26179156642faab7aca13e1aa900d",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0, y: -0.000012700000070253736, z: -0.62 },
      }}
      {...props}
    />
  )
}