import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["K"],
  pin2: ["A"]
} as const

export const H15VHD3U = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <port name="pin2" pinNumber={2} aliases={["A"]} direction="right" schX={0.4} schY={0} schStemLength={0.2} />
          <port name="pin1" pinNumber={1} aliases={["K"]} direction="left" schX={-0.4} schY={0} schStemLength={0.2} />
          <schematicpath points={[{"x":-0.14,"y":0.14},{"x":-0.1,"y":0.1},{"x":-0.1,"y":-0.1},{"x":-0.06,"y":-0.14}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.2,"y":0},{"x":0.1,"y":0}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.1,"y":0},{"x":-0.2,"y":0}]} strokeColor="#880000" />
          <schematicpath svgPath="M 0.1 0.14 L -0.1 0 L 0.1 -0.14 Z" strokeColor="#880000" isFilled fillColor="#880000" />
          <schematictext schX={0} schY={0.34} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C20615812"
  ]
}}
      manufacturerPartNumber="H15VHD3U"
      footprint={<footprint>
        <smtpad portHints={["pin2"]} pcbX="1.097534mm" pcbY="0mm" width="0.8450072mm" height="0.4549902mm" shape="rect" />
<smtpad portHints={["pin1"]} pcbX="-1.097534mm" pcbY="0mm" width="0.8450072mm" height="0.4549902mm" shape="rect" />
<courtyardoutline outline={[{"x":-1.7700376000000233,"y":0.8900037999999313},{"x":1.7700375999999096,"y":0.8900037999999313},{"x":1.7700375999999096,"y":-0.8899784000000182},{"x":-1.7700376000000233,"y":-0.8899784000000182},{"x":-1.7700376000000233,"y":0.8900037999999313}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20615812.obj?uuid=aeb26179156642faab7aca13e1aa900d",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20615812.step?uuid=aeb26179156642faab7aca13e1aa900d",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0, y: -0.000012700000070253736, z: -0.62 },
      }}
      {...props}
    />
  )
}