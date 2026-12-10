import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["OUT"],
  pin2: ["V_NEG"],
  pin3: ["IN_POS"],
  pin4: ["IN_NEG"],
  pin5: ["REF"],
  pin6: ["V_POS"]
} as const

export const TLV3012BIDBVR = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      symbol={
        <symbol>
          <schematicpath points={[{"x":-0.4,"y":0.6},{"x":-0.16,"y":0.28}]} strokeColor="#880000" />
          <port name="pin5" pinNumber={5} aliases={["REF"]} direction="left" schX={-0.8} schY={0.6} schStemLength={0.4} />
          <port name="pin6" pinNumber={6} aliases={["V_POS"]} direction="up" schX={0} schY={0.8} schStemLength={0.4} />
          <port name="pin2" pinNumber={2} aliases={["V_NEG"]} direction="down" schX={0} schY={-0.8} schStemLength={0.4} />
          <schematicpath points={[{"x":-0.4,"y":-0.4},{"x":0.4,"y":0},{"x":-0.4,"y":0.4},{"x":-0.4,"y":-0.4}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.32,"y":0.2},{"x":-0.2,"y":0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.32,"y":-0.2},{"x":-0.2,"y":-0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":-0.26,"y":-0.14},{"x":-0.26,"y":-0.26}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0,"y":0.4},{"x":0,"y":0.2}]} strokeColor="#880000" />
          <schematicpath points={[{"x":0,"y":-0.2},{"x":0,"y":-0.4}]} strokeColor="#880000" />
          <port name="pin4" pinNumber={4} aliases={["IN_NEG"]} direction="left" schX={-0.8} schY={0.2} schStemLength={0.4} />
          <port name="pin1" pinNumber={1} aliases={["OUT"]} direction="right" schX={0.8} schY={0} schStemLength={0.4} />
          <port name="pin3" pinNumber={3} aliases={["IN_POS"]} direction="left" schX={-0.8} schY={-0.2} schStemLength={0.4} />
          <schematictext schX={-0.001} schY={1.022} text="{NAME}" fontSize={0.2} anchor="bottom_center" />
        </symbol>
      }
      supplierPartNumbers={{
  "jlcpcb": [
    "C20345924"
  ]
}}
      manufacturerPartNumber="TLV3012BIDBVR"
      footprint={<footprint>
        <smtpad portHints={["pin1"]} pcbX="-0.94996mm" pcbY="-1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<smtpad portHints={["pin2"]} pcbX="0mm" pcbY="-1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<smtpad portHints={["pin3"]} pcbX="0.94996mm" pcbY="-1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<smtpad portHints={["pin4"]} pcbX="0.94996mm" pcbY="1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<smtpad portHints={["pin5"]} pcbX="0mm" pcbY="1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<smtpad portHints={["pin6"]} pcbX="-0.94996mm" pcbY="1.145032mm" width="0.532003mm" height="0.9899904mm" shape="rect" />
<silkscreenpath route={[{"x":-1.5261844000000053,"y":-0.9262110000000092},{"x":-1.5261844000000053,"y":0.9261855999999966}]} />
<silkscreenpath route={[{"x":1.5262097999999895,"y":-0.9262110000000092},{"x":1.5262097999999895,"y":0.9261855999999966}]} />
<silkscreencircle pcbX="-1.651mm" pcbY="-1.27mm" radius="0.100076mm" />
<silkscreentext text="{NAME}" pcbX="-0.1143mm" pcbY="2.651mm" anchorAlignment="center" fontSize="1mm" />
<courtyardoutline outline={[{"x":-1.7000098000000037,"y":1.8900271999999916},{"x":1.699984399999991,"y":1.8900271999999916},{"x":1.699984399999991,"y":-1.8900272000000058},{"x":-1.7000098000000037,"y":-1.8900272000000058},{"x":-1.7000098000000037,"y":1.8900271999999916}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20345924.obj?uuid=43b2a20ee9954fe6ad07adcfd938bf98",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C20345924.step?uuid=43b2a20ee9954fe6ad07adcfd938bf98",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0.000012700000013410317, y: 0, z: -0.85 },
      }}
      {...props}
    />
  )
}