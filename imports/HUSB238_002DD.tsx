import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["VIN"],
  pin2: ["D_POS"],
  pin3: ["D_NEG"],
  pin4: ["CC1"],
  pin5: ["CC2"],
  pin6: ["SDA"],
  pin7: ["SCL"],
  pin8: ["VSET"],
  pin9: ["ISET"],
  pin10: ["GATE"],
  pin11: ["GND"]
} as const

const pinAttributes = {
  pin1: {isInput: true, capabilities: [], requiresPower: true, mustBeConnected: true, shouldHaveDecouplingCapacitor: true, recommendedDecouplingCapacitorCapacitance: "1uF"},
  pin11: {capabilities: [], requiresGround: true, requiresVoltage: 0, mustBeConnected: true},
  pin10: {isOutput: true, capabilities: [], canUseOpenDrain: true},
  pin9: {isInput: true, capabilities: []},
  pin8: {isInput: true, capabilities: []},
  pin7: {isInput: true, capabilities: ["i2c_scl"], needsExternalPullup: true},
  pin6: {isInput: true, isOutput: true, isBidirectional: true, capabilities: ["i2c_sda"], needsExternalPullup: true, canUseOpenDrain: true},
  pin5: {isInput: true, isOutput: true, isBidirectional: true, capabilities: []},
  pin4: {isInput: true, isOutput: true, isBidirectional: true, capabilities: []},
  pin3: {isInput: true, isOutput: true, isBidirectional: true, capabilities: []},
  pin2: {isInput: true, isOutput: true, isBidirectional: true, capabilities: []}
} satisfies NonNullable<ChipProps["pinAttributes"]>

export const HUSB238_002DD = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      pinAttributes={pinAttributes}
      supplierPartNumbers={{
  "jlcpcb": [
    "C7471904"
  ]
}}
      manufacturerPartNumber="HUSB238_002DD"
      footprint={<footprint>
        <smtpad portHints={["pin11"]} pcbX="0mm" pcbY="0mm" width="2.499995mm" height="1.499997mm" shape="rect" />
<smtpad portHints={["pin10"]} pcbX="-0.999998mm" pcbY="1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin9"]} pcbX="-0.499872mm" pcbY="1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin8"]} pcbX="0mm" pcbY="1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin7"]} pcbX="0.500126mm" pcbY="1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin6"]} pcbX="0.999998mm" pcbY="1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin5"]} pcbX="0.999998mm" pcbY="-1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin4"]} pcbX="0.500126mm" pcbY="-1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin3"]} pcbX="0mm" pcbY="-1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin2"]} pcbX="-0.499872mm" pcbY="-1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<smtpad portHints={["pin1"]} pcbX="-0.999998mm" pcbY="-1.407414mm" width="0.2800096mm" height="0.6649974mm" shape="rect" />
<silkscreenpath route={[{"x":1.3305282000000034,"y":-1.5762223999998923},{"x":1.576222400000006,"y":-1.5762223999998923},{"x":1.576222400000006,"y":1.576222400000006},{"x":1.3305282000000034,"y":1.576222400000006}]} />
<silkscreenpath route={[{"x":-1.3305282000000034,"y":-1.5762223999998923},{"x":-1.576222400000006,"y":-1.5762223999998923},{"x":-1.576222400000006,"y":1.576222400000006},{"x":-1.3305282000000034,"y":1.576222400000006}]} />
<silkscreencircle pcbX="-0.999998mm" pcbY="-2.040128mm" radius="0.07493mm" />
<silkscreentext text="{NAME}" pcbX="0mm" pcbY="2.7526mm" anchorAlignment="center" fontSize="1mm" />
<courtyardoutline outline={[{"x":-1.7499969999998939,"y":1.9899127000001045},{"x":1.7499969999998939,"y":1.9899127000001045},{"x":1.7499969999998939,"y":-1.9899127000001045},{"x":-1.7499969999998939,"y":-1.9899127000001045},{"x":-1.7499969999998939,"y":1.9899127000001045}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C7471904.obj?uuid=dec90456a97c451493923495c43c6de5",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C7471904.step?uuid=dec90456a97c451493923495c43c6de5",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0, y: 0, z: -0.02 },
      }}
      {...props}
    />
  )
}