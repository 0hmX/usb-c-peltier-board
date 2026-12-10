import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"],
  pin3: ["pin3"],
  pin4: ["pin4"]
} as const

export const B4B_ZR_LF__SN_ = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      supplierPartNumbers={{
  "jlcpcb": [
    "C157997"
  ]
}}
      manufacturerPartNumber="B4B-ZR(LF)(SN)"
      footprint={<footprint insertionDirection="from_above">
        <platedhole  portHints={["pin1"]} pcbX="2.249932mm" pcbY="0mm" holeWidth="0.7500112mm" holeHeight="0.7500112mm" outerWidth="1.1999976mm" outerHeight="1.1999976mm" rectPad={true} pcbRotation="0deg" shape="pill" />
<platedhole  portHints={["pin2"]} pcbX="0.750062mm" pcbY="0mm" outerDiameter="1.1999976mm" holeDiameter="0.7500112mm" shape="circle" />
<platedhole  portHints={["pin3"]} pcbX="-0.750062mm" pcbY="0mm" outerDiameter="1.1999976mm" holeDiameter="0.7500112mm" shape="circle" />
<platedhole  portHints={["pin4"]} pcbX="-2.249932mm" pcbY="0mm" outerDiameter="1.1999976mm" holeDiameter="0.7500112mm" shape="circle" />
<silkscreenpath route={[{"x":3.7500051999999187,"y":-0.00005079999993995443},{"x":3.350005999999894,"y":-0.00005079999993995443}]} />
<silkscreenpath route={[{"x":-3.3499806000000945,"y":-0.9500108000000864},{"x":-3.3499806000000945,"y":1.7999964000000546},{"x":3.3502599999999347,"y":1.800860000000057},{"x":3.3502599999999347,"y":-0.9499599999999191},{"x":-3.3502600000000484,"y":-0.9499599999999191}]} />
<silkscreenpath route={[{"x":-3.3499806000000945,"y":0.04998720000003232},{"x":-3.749979800000119,"y":0.04998720000003232}]} />
<silkscreenpath route={[{"x":-3.749979800000119,"y":2.1999955999999656},{"x":3.7500051999999187,"y":2.1999955999999656}]} />
<silkscreenpath route={[{"x":3.7500305999999455,"y":2.1999955999999656},{"x":3.7500305999999455,"y":-1.299997400000052}]} />
<silkscreenpath route={[{"x":3.7500305999999455,"y":-1.3000227999998515},{"x":-3.749979800000119,"y":-1.299997400000052}]} />
<silkscreenpath route={[{"x":-3.749979800000119,"y":-1.3000227999998515},{"x":-3.749979800000119,"y":2.1999955999999656}]} />
<silkscreenpath route={[{"x":3.7500051999999187,"y":-0.6500368000000663},{"x":3.350005999999894,"y":-0.6500368000000663}]} />
<silkscreenpath route={[{"x":-3.3499806000000945,"y":-0.5999987999999803},{"x":-3.749979800000119,"y":-0.5999987999999803}]} />
<silkscreencircle pcbX="4.15mm" pcbY="-1.05mm" radius="0.24mm" />
<silkscreentext text="{NAME}" pcbX="0mm" pcbY="3.2352mm" anchorAlignment="center" fontSize="1mm" />
<fabricationnotepath route={[{"x":-3.749979800000119,"y":2.1999956000000793},{"x":3.7500051999999187,"y":2.1999956000000793},{"x":3.7500051999999187,"y":0.09999980000009145},{"x":3.4500057999998717,"y":0.09999980000009145},{"x":3.4500057999998717,"y":1.8999962000000323},{"x":-3.4499804000000722,"y":1.8999962000000323},{"x":-3.4499804000000722,"y":0.09999980000009145},{"x":-3.749979800000119,"y":0.09999980000009145},{"x":-3.749979800000119,"y":0.14998700000001008},{"x":-3.749979800000119,"y":2.1999956000000793}]} strokeWidth="0mm" isFilled hasStroke={false} />
<fabricationnotepath route={[{"x":-3.749979800000119,"y":-1.250010199999906},{"x":-3.749979800000119,"y":-0.5999987999999803},{"x":-3.4499804000000722,"y":-0.5999987999999803},{"x":-3.4499804000000722,"y":-0.9500107999999727},{"x":3.4500057999998717,"y":-0.9500107999999727},{"x":3.4500057999998717,"y":-0.49999899999988884},{"x":3.7500051999999187,"y":-0.49999899999988884},{"x":3.7500051999999187,"y":-1.250010199999906},{"x":-3.749979800000119,"y":-1.250010199999906}]} strokeWidth="0mm" isFilled hasStroke={false} />
<courtyardoutline outline={[{"x":-3.999979800000119,"y":2.4630004000000554},{"x":4.000005199999919,"y":2.4630004000000554},{"x":4.000005199999919,"y":-1.5369925999999623},{"x":-3.999979800000119,"y":-1.5369925999999623},{"x":-3.999979800000119,"y":2.4630004000000554}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C157997.obj?uuid=ec3c92e09a8d42718b94832d25093c25",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C157997.step?uuid=ec3c92e09a8d42718b94832d25093c25",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: -0.000512699999842825, y: -0.4630038999999897, z: -0.0000054000000004883475 },
      }}
      {...props}
    />
  )
}