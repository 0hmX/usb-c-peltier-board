import type { ConnectorProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["pin1"],
  pin2: ["pin2"],
  pin3: ["pin3"],
  pin4: ["pin4"]
} as const

export const B4B_XH_A_BK_LF__SN_ = (props: ConnectorProps) => {
  return (
    <connector
      pinLabels={pinLabels}
      supplierPartNumbers={{
  "jlcpcb": [
    "C566013"
  ]
}}
      manufacturerPartNumber="B4B-XH-A-BK(LF)(SN)"
      footprint={<footprint insertionDirection="from_above">
        <platedhole  portHints={["pin4"]} pcbX="3.750056mm" pcbY="0mm" outerDiameter="1.5999968mm" holeDiameter="0.999998mm" shape="circle" />
<platedhole  portHints={["pin3"]} pcbX="1.249934mm" pcbY="0mm" outerDiameter="1.5999968mm" holeDiameter="0.999998mm" shape="circle" />
<platedhole  portHints={["pin2"]} pcbX="-1.249934mm" pcbY="0mm" outerDiameter="1.5999968mm" holeDiameter="0.999998mm" shape="circle" />
<platedhole  portHints={["pin1"]} pcbX="-3.750056mm" pcbY="0mm" holeWidth="0.999998mm" holeHeight="0.999998mm" outerWidth="1.5999968mm" outerHeight="1.5999968mm" rectPad={true} pcbRotation="180deg" shape="pill" />
<silkscreenpath route={[{"x":-3.1098997999999938,"y":2.349931799999922},{"x":-3.1098997999999938,"y":1.5998951999999917},{"x":3.050006600000188,"y":1.5999967999999853}]} />
<silkscreenpath route={[{"x":5.4500017999999955,"y":-2.5999947999998767},{"x":-5.449976399999969,"y":-2.6000964000000977},{"x":-5.449976399999969,"y":1.5998951999999917},{"x":-4.449978399999964,"y":1.5998951999999917},{"x":-4.449978399999964,"y":2.349931799999922}]} />
<silkscreenpath route={[{"x":3.0499812000000475,"y":1.5999460000000454},{"x":3.0499812000000475,"y":2.3499826000000894}]} />
<silkscreenpath route={[{"x":4.346829000000071,"y":2.3499826000000894},{"x":4.346829000000071,"y":1.5999460000000454},{"x":5.449900200000002,"y":1.5999460000000454},{"x":5.449900200000002,"y":-2.6000455999999303}]} />
<silkscreenpath route={[{"x":6.1999876000000995,"y":2.3499826000000894},{"x":6.1999876000000995,"y":-3.39999320000004}]} />
<silkscreenpath route={[{"x":6.1999876000000995,"y":-3.4000694000000067},{"x":-6.200038399999812,"y":-3.4000694000000067}]} />
<silkscreenpath route={[{"x":-6.200038399999812,"y":2.3499064000001226},{"x":-6.200038399999812,"y":-3.4000694000000067}]} />
<silkscreenpath route={[{"x":6.1999876000000995,"y":2.3499064000001226},{"x":-6.200038399999812,"y":2.3499064000001226}]} />
<silkscreentext text="{NAME}" pcbX="-0.028956mm" pcbY="3.3622mm" anchorAlignment="center" fontSize="1mm" />
<fabricationnotepath route={[{"x":4.346829000000071,"y":2.3499826000000894},{"x":4.346829000000071,"y":1.5999460000000454},{"x":5.449900200000002,"y":1.5999460000000454},{"x":5.449900200000002,"y":-2.6000455999999303},{"x":-5.449976399999969,"y":-2.6000455999999303},{"x":-5.449976399999969,"y":-2.600096399999984},{"x":-5.449976399999969,"y":1.5998952000001054},{"x":-4.44997839999985,"y":1.5998952000001054},{"x":-4.44997839999985,"y":2.3499318000000358},{"x":-6.200038399999926,"y":2.3499318000000358},{"x":-6.200038399999926,"y":2.349906400000009},{"x":-6.200038399999926,"y":-3.4000694000000067},{"x":6.1999876000000995,"y":-3.4000694000000067},{"x":6.1999876000000995,"y":2.3499826000000894},{"x":4.346829000000071,"y":2.3499826000000894}]} strokeWidth="0mm" isFilled hasStroke={false} />
<fabricationnotepath route={[{"x":3.050006600000188,"y":1.5999967999999853},{"x":3.0499812000000475,"y":1.5999967999999853},{"x":3.0499812000000475,"y":2.3499826000000894},{"x":-3.1098997999999938,"y":2.3499826000000894},{"x":-3.1098997999999938,"y":2.3499318000000358},{"x":-3.1098997999999938,"y":1.5998952000001054},{"x":3.050006600000188,"y":1.5999967999999853}]} strokeWidth="0mm" isFilled hasStroke={false} />
<courtyardoutline outline={[{"x":-6.449987599999986,"y":2.6000080000000025},{"x":6.4499876000000995,"y":2.6000080000000025},{"x":6.4499876000000995,"y":-3.64999320000004},{"x":-6.449987599999986,"y":-3.64999320000004},{"x":-6.449987599999986,"y":2.6000080000000025}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C566013.obj?uuid=ee369ec301ed4360ab6bee4b32b27f1d",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C566013.step?uuid=ee369ec301ed4360ab6bee4b32b27f1d",
        pcbRotationOffset: 180,
        modelOriginPosition: { x: 0, y: -0.5249926000000187, z: 0.09999300000000044 },
      }}
      {...props}
    />
  )
}
