import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["C1"],
  pin2: ["C2"],
  pin3: ["A"]
} as const

export const PESD3V3S2UT_215 = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":-0.4,"y":-0.2},{"x":0,"y":-0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.1,"y":-0.3},{"x":-0.3,"y":-0.2},{"x":-0.1,"y":-0.1},{"x":-0.1,"y":-0.3}]} strokeColor="#880000" />
          <port name="pin1" pinNumber={1} aliases={["C1"]} direction="left" schX={-0.6} schY={0.2} schStemLength={0.2} />
          <port name="pin2" pinNumber={2} aliases={["C2"]} direction="left" schX={-0.6} schY={-0.2} schStemLength={0.2} />
          <schematicpath points={[{"x":-0.3,"y":0.1},{"x":-0.24,"y":0.1}]} strokeColor="#8D2323" />
          <schematicpath points={[{"x":0,"y":0.2},{"x":-0.4,"y":0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.1,"y":0.1},{"x":-0.3,"y":0.2},{"x":-0.1,"y":0.3},{"x":-0.1,"y":0.1}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.3,"y":0.3},{"x":-0.3,"y":0.1}]} strokeColor="#8D2323" />
          <schematicrect schX={-0.1} schY={0} width={0.6} height={0.8} strokeWidth={0.02} color="#880000" />
          <schematicpath points={[{"x":0,"y":0.2},{"x":0,"y":-0.2}]} strokeColor="#880000" />
          <port name="pin3" pinNumber={3} aliases={["A"]} direction="right" schX={0.4} schY={0} schStemLength={0.2} />
          <schematicpath points={[{"x":0.2,"y":0},{"x":0,"y":0}]} strokeColor="#880000" />
          <schematiccircle center={{ x: 0, y: 0 }} radius={0.02} strokeWidth={0.02} color="#880000" isFilled fillColor="#880000" />
          <schematicpath points={[{"x":-0.3,"y":-0.1},{"x":-0.3,"y":-0.3}]} strokeColor="#8D2323" />
          <schematicpath points={[{"x":-0.3,"y":-0.3},{"x":-0.24,"y":-0.3}]} strokeColor="#8D2323" />
          <schematictext schX={-0.101} schY={0.61} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C84276"
  ]
}}
      manufacturerPartNumber="PESD3V3S2UT,215"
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
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C84276.obj?uuid=d777607a152f4f3aac9bb0d0c14ed6fd",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C84276.step?uuid=d777607a152f4f3aac9bb0d0c14ed6fd",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 0.00003809999999759839, y: -0.00003810000001180924, z: 0.050795 },
      }}
      {...props}
    />
  )
}