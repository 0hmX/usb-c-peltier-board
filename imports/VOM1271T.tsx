import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: ["LED_ANODE"],
  pin2: ["LED_CATHODE"],
  pin3: ["SOURCE"],
  pin4: ["GATE"]
} as const

export const VOM1271T = (props: ChipProps<typeof pinLabels>) => {
  return (
    <chip
      pinLabels={pinLabels}
      pinAttributes={{
        pin1: { isPassive: true }, pin2: { isPassive: true },
        pin3: { isPassive: true }, pin4: { isOutput: true },
      }}
      supplierPartNumbers={{
  "jlcpcb": [
    "C146286"
  ]
}}
      manufacturerPartNumber="VOM1271T"
      footprint={<footprint>
        <smtpad portHints={["pin4"]} pcbX="-1.27mm" pcbY="3.124962mm" width="0.8999982mm" height="1.1500104mm" shape="rect" />
<smtpad portHints={["pin3"]} pcbX="1.27mm" pcbY="3.124962mm" width="0.8999982mm" height="1.1500104mm" shape="rect" />
<smtpad portHints={["pin2"]} pcbX="1.27mm" pcbY="-3.124962mm" width="0.8999982mm" height="1.1500104mm" shape="rect" />
<smtpad portHints={["pin1"]} pcbX="-1.27mm" pcbY="-3.124962mm" width="0.8999982mm" height="1.1500104mm" shape="rect" />
<silkscreenpath route={[{"x":2.450134799999887,"y":2.2999953999999434},{"x":2.450134799999887,"y":-2.300046199999997}]} />
<silkscreenpath route={[{"x":-2.449855399999933,"y":2.2999953999999434},{"x":2.450134799999887,"y":2.2999953999999434}]} />
<silkscreenpath route={[{"x":-2.449855399999933,"y":-2.300046199999997},{"x":-2.449855399999933,"y":2.2999953999999434}]} />
<silkscreenpath route={[{"x":2.450134799999887,"y":-2.300046199999997},{"x":-2.449855399999933,"y":-2.300046199999997}]} />
<silkscreenpath route={[{"x":-2.0500086000000692,"y":-1.701291999999853},{"x":-1.8993665702960243,"y":-1.8500330559975282},{"x":-1.7499891759852062,"y":-1.7000219999997626},{"x":-1.899366570296138,"y":-1.5500109440022243},{"x":-2.0500086000000692,"y":-1.6987520000000131}]} />
<silkscreenpath route={[{"x":-2.399995200000035,"y":-2.999994000000015},{"x":-2.24935317029599,"y":-3.1487350559975766},{"x":-2.0999757759852855,"y":-2.9987239999999247},{"x":-2.24935317029599,"y":-2.8487129440022727},{"x":-2.399995200000035,"y":-2.9974540000000616}]} />
<silkscreentext text="{NAME}" pcbX="-0.0123952mm" pcbY="4.695827mm" anchorAlignment="center" fontSize="1mm" />
<courtyardoutline outline={[{"x":-2.719997600000056,"y":3.9499671999999464},{"x":2.6999823999999535,"y":3.9499671999999464},{"x":2.6999823999999535,"y":-3.9499671999999464},{"x":-2.719997600000056,"y":-3.9499671999999464},{"x":-2.719997600000056,"y":3.9499671999999464}]} />
      </footprint>}
      cadModel={{
        objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C146286.obj?uuid=9fd5554265f049c79e727ffbaaa69c58",
        stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C146286.step?uuid=9fd5554265f049c79e727ffbaaa69c58",
        pcbRotationOffset: 0,
        modelOriginPosition: { x: 0.010007599999994454, y: 0.004978399999913563, z: -1.11 },
      }}
      {...props}
    />
  )
}