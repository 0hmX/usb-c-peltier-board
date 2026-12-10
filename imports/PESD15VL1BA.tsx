import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"]
} as const

export const PESD15VL1BA = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":0.3,"y":0},{"x":-0.18,"y":0}]} strokeColor="#880000" />
          <schematicpath svgPath="M 0 0.12 L -0.2 0 L 0 -0.12 Z" strokeColor="#880000" isFilled fillColor="#880000" />
          <schematicpath points={[{"x":-0.2,"y":-0.14},{"x":-0.2,"y":0.14}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.2,"y":-0.14},{"x":-0.24,"y":-0.18}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.2,"y":0.14},{"x":-0.16,"y":0.18}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.3,"y":-0.14},{"x":0.26,"y":-0.18}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.3,"y":0.14},{"x":0.34,"y":0.18}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.3,"y":0.14},{"x":0.3,"y":-0.14}]} strokeColor="#880000" />
          <schematicpath svgPath="M 0.1 -0.12 L 0.3 0 L 0.1 0.12 Z" strokeColor="#880000" isFilled fillColor="#880000" />
          <port name="pin1" pinNumber={1} aliases={["1"]} direction="left" schX={-0.5} schY={0} schStemLength={0.3} />
          <port name="pin2" pinNumber={2} aliases={["2"]} direction="right" schX={0.6} schY={0} schStemLength={0.3} />
          <schematictext schX={0.05} schY={0.38} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C20611849"
  ]
}}
      manufacturerPartNumber="PESD15VL1BA"
      footprint="smdpads2_p2.41mm_pw0.8mm_ph0.8mm_cyw3.71mm_cyh1.8mm"
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20611849.obj?uuid=5284e5723bda45e1a33dc55b8531c926",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20611849.step?uuid=5284e5723bda45e1a33dc55b8531c926",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0.00003810000009707437, y: -0.00016510000000380387, z: 0 },
      }}
      {...props}
    />
  )
}