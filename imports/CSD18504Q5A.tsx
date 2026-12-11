import { Fragment } from "react"
import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["S3"],
  pin2: ["S2"],
  pin3: ["S1"],
  pin4: ["G"],
  pin5: ["D4"],
  pin6: ["D3"],
  pin7: ["D2"],
  pin8: ["D1"],
  pin9: ["D5"]
} as const

const drains = [5, 6, 7, 8, 9] as const
const sources = [1, 2, 3] as const
export const CSD18504Q5A = ({ gateRight = false, ...props }: ChipProps<typeof pinLabels> & {
  gateRight?: boolean
}) => {
  const side = gateRight ? -1 : 1
  return (
    <chip
      pinLabels={pinLabels}
      pinAttributes={{
        pin1: { isPassive: true }, pin2: { isPassive: true }, pin3: { isPassive: true },
        pin4: { isInput: true },
        pin5: { isPassive: true }, pin6: { isPassive: true }, pin7: { isPassive: true },
        pin8: { isPassive: true }, pin9: { isPassive: true },
      }}
      symbol={<symbol>
        {drains.map((pin, index) => <Fragment key={pin}>
          <port name={`pin${pin}`} pinNumber={pin} schX={(index - 2) * 0.5} schY={1.35}
            direction="up" schStemLength={0.25} />
        </Fragment>)}
        {sources.map((pin, index) => <Fragment key={pin}>
          <port name={`pin${pin}`} pinNumber={pin} schX={(index - 1) * 0.5} schY={-1.35}
            direction="down" schStemLength={0.25} />
        </Fragment>)}
        <port name="pin4" pinNumber={4} schX={-1.6 * side} schY={0}
          direction={gateRight ? "right" : "left"} schStemLength={0.25} />
        {/* Draw the parallel package pads on common source and drain bars. */}
        <schematicpath svgPath={`M -1 1.10 H 1 M -0.5 -1.10 H 0.5 M 0 1.10 V 0.46 M 0 -1.10 V -0.46
          M ${-1.35 * side} 0 H ${-0.6 * side} M ${-0.6 * side} -0.45 V 0.45
          M ${-0.49 * side} -0.45 V -0.25 M ${-0.49 * side} -0.1 V 0.1 M ${-0.49 * side} 0.25 V 0.45`}
          strokeColor="#880000" />
        <schematicpath svgPath={`M ${-0.49 * side} 0.35 H 0 V 0.46 H ${0.5 * side} V 0.10
          M ${-0.49 * side} -0.35 H 0 V -0.46 H ${0.5 * side} V -0.15
          M ${-0.49 * side} 0 H 0 V -0.35 M ${0.35 * side} 0.10 H ${0.65 * side}`}
          strokeColor="#880000" />
        <schematicpath svgPath={`M ${-0.39 * side} 0 L ${-0.12 * side} 0.10 V -0.10 Z
          M ${0.5 * side} 0.10 L ${0.65 * side} -0.15 H ${0.35 * side} Z`}
          strokeColor="#880000" isFilled fillColor="#880000" />
        <schematictext schX={0.83 * side} schY={0.29} text="{NAME}" fontSize={0.2}
          anchor={gateRight ? "right" : "left"} />
      </symbol>}
      supplierPartNumbers={{
  "jlcpcb": [
    "C78118"
  ]
}}
      manufacturerPartNumber="CSD18504Q5A"
      footprint={<footprint>
        <smtpad portHints={["pin4"]} pcbX="1.902587mm" pcbY="-2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin3"]} pcbX="0.632587mm" pcbY="-2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin2"]} pcbX="-0.637413mm" pcbY="-2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin1"]} pcbX="-1.907413mm" pcbY="-2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin8"]} pcbX="-1.902333mm" pcbY="2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin7"]} pcbX="-0.632333mm" pcbY="2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin6"]} pcbX="0.637667mm" pcbY="2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin5"]} pcbX="1.907413mm" pcbY="2.749931mm" width="0.580009mm" height="1.1999976mm" shape="rect" />
<smtpad portHints={["pin9"]} pcbX="0mm" pcbY="0.6459982mm" width="4.3999912mm" height="3.7999924mm" shape="rect" />
<silkscreenpath route={[{"x":-2.428570200000081,"y":-2.917012199999931},{"x":-2.542438400000151,"y":-2.917012199999931},{"x":-2.542438400000151,"y":3.05198780000012}]} />
<silkscreenpath route={[{"x":-1.1585702000000992,"y":-2.917012199999931},{"x":-1.386281199999985,"y":-2.917012199999931}]} />
<silkscreenpath route={[{"x":0.11142979999988256,"y":-2.917012199999931},{"x":-0.11628120000011677,"y":-2.917012199999931}]} />
<silkscreenpath route={[{"x":1.3814297999998644,"y":-2.917012199999931},{"x":1.153718799999865,"y":-2.917012199999931}]} />
<silkscreenpath route={[{"x":2.4186387999999397,"y":3.05198780000012},{"x":2.53756159999989,"y":3.05198780000012},{"x":2.53756159999989,"y":-2.917012199999931},{"x":2.4237187999999605,"y":-2.917012199999931}]} />
<silkscreenpath route={[{"x":1.1587987999998859,"y":3.05198780000012},{"x":1.3763243999999304,"y":3.05198780000012}]} />
<silkscreenpath route={[{"x":-0.11120120000009592,"y":3.05198780000012},{"x":0.11650979999990341,"y":3.05198780000012}]} />
<silkscreenpath route={[{"x":-1.3812012000000777,"y":3.05198780000012},{"x":-1.1534902000000784,"y":3.05198780000012}]} />
<silkscreenpath route={[{"x":-2.542438400000151,"y":3.05198780000012},{"x":-2.423490200000174,"y":3.05198780000012}]} />
<silkscreenpath route={[{"x":-2.669463800000017,"y":-3.8100253999999723},{"x":-2.544375271495369,"y":-3.9332137800493},{"x":-2.4205502797606187,"y":-3.8087553999998818},{"x":-2.544375271495369,"y":-3.684297019950691},{"x":-2.669463800000017,"y":-3.8074853999997913}]} />
<silkscreentext text="{NAME}" pcbX="-0.075311mm" pcbY="4.360293mm" anchorAlignment="center" fontSize="1mm" />
<courtyardoutline outline={[{"x":-2.7499950000001263,"y":3.599929799999927},{"x":2.749994999999899,"y":3.599929799999927},{"x":2.749994999999899,"y":-3.599929799999927},{"x":-2.7499950000001263,"y":-3.599929799999927},{"x":-2.7499950000001263,"y":3.599929799999927}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C78118.obj?uuid=1b453173991a4f84bd969ee3c476fcb4",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C78118.step?uuid=1b453173991a4f84bd969ee3c476fcb4",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0, y: -0.000012700000070253736, z: -0.264 },
      }}
      {...props}
    />
  )
}