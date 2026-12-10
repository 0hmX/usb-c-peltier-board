import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"],
  pin3: ["pin3"]
} as const

export const PESD5V0S2BT_215 = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":-0.8,"y":0.4},{"x":0.8,"y":0.4},{"x":0.8,"y":-0.4},{"x":-0.8,"y":-0.4},{"x":-0.8,"y":0.4}]} strokeWidth={0.02} strokeColor="#880000" isFilled fillColor="#FFFFFF" />
          <port name="pin1" pinNumber={1} aliases={["1"]} direction="down" schX={-0.4} schY={-0.8} schStemLength={0.4} />
          <port name="pin2" pinNumber={2} aliases={["2"]} direction="down" schX={0.4} schY={-0.8} schStemLength={0.4} />
          <port name="pin3" pinNumber={3} aliases={["3"]} direction="up" schX={0} schY={0.8} schStemLength={0.4} />
          <schematicpath points={[{"x":-0.4,"y":-0.4},{"x":-0.4,"y":0.2},{"x":0.4,"y":0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0,"y":0.4},{"x":0,"y":0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.6,"y":0},{"x":-0.4,"y":-0.2},{"x":-0.2,"y":0},{"x":-0.6,"y":0}]} strokeColor="#880000" isFilled fillColor="#880000" />
          <schematicpath points={[{"x":-0.2,"y":-0.2},{"x":-0.62,"y":-0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.62,"y":-0.2},{"x":-0.62,"y":-0.14}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.4,"y":0.2},{"x":0.4,"y":-0.4}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.2,"y":0},{"x":0.4,"y":-0.2},{"x":0.6,"y":0},{"x":0.2,"y":0}]} strokeColor="#880000" isFilled fillColor="#880000" />
          <schematicpath points={[{"x":0.6,"y":-0.2},{"x":0.18,"y":-0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0.18,"y":-0.2},{"x":0.18,"y":-0.14}]} strokeColor="#880000" />
          <schematicpath svgPath="M 0.02 0.2 A 0.02 0.02 0 1 1 0.02 0.19996" strokeColor="#880000" />
          <schematictext schX={0} schY={1.04} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C49338"
  ]
}}
      manufacturerPartNumber="PESD5V0S2BT,215"
      footprint={<footprint>
        <smtpad portHints={["pin2"]} pcbX="1.149985mm" pcbY="0.94996mm" width="0.999998mm" height="0.5999988mm" shape="rect" />
<smtpad portHints={["pin3"]} pcbX="-1.149985mm" pcbY="0mm" width="0.999998mm" height="0.5999988mm" shape="rect" />
<smtpad portHints={["pin1"]} pcbX="1.149985mm" pcbY="-0.94996mm" width="0.999998mm" height="0.5999988mm" shape="rect" />
<silkscreenpath route={[{"x":-0.6999731999999881,"y":0.6359398000000027},{"x":-0.6999731999999881,"y":1.4999461999999966}]} />
<silkscreenpath route={[{"x":-0.6999731999999881,"y":1.4999461999999966},{"x":0.30005020000000115,"y":1.4999461999999966}]} />
<silkscreenpath route={[{"x":0.7000239999999991,"y":-0.31402020000000164},{"x":0.7000239999999991,"y":0.31391859999999383}]} />
<silkscreenpath route={[{"x":-0.6999731999999881,"y":-1.5000478000000044},{"x":-0.6999731999999881,"y":-0.6360414000000105}]} />
<silkscreenpath route={[{"x":-0.6999731999999881,"y":-1.5000478000000044},{"x":0.30005020000000115,"y":-1.5000478000000044}]} />
<silkscreentext text="{NAME}" pcbX="0.133223mm" pcbY="2.49606mm" anchorAlignment="center" fontSize="1mm" />
<courtyardoutline outline={[{"x":-1.8999840000000034,"y":1.6999589999999927},{"x":1.8999840000000034,"y":1.6999589999999927},{"x":1.8999840000000034,"y":-1.700035200000002},{"x":-1.8999840000000034,"y":-1.700035200000002},{"x":-1.8999840000000034,"y":1.6999589999999927}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C49338.obj?uuid=d777607a152f4f3aac9bb0d0c14ed6fd",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C49338.step?uuid=d777607a152f4f3aac9bb0d0c14ed6fd",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 0.00003809999999759839, y: -0.00003810000001180924, z: 0.050795 },
      }}
      {...props}
    />
  )
}