import { B04B_XASK_1_LF__SN_ as ProbeHeader } from "../../imports/B04B_XASK_1_LF__SN_"
import { Cap, EsdArray, Res } from "./parts"

export function ProbePort({ index, pt100, sheet, schY, pcbX, pcbY }: {
  index: 1 | 2 | 3 | 4
  pt100: boolean
  sheet: "CH1" | "CH2"
  schY: number
  pcbX: number
  pcbY: number
}) {
  const section = `PROBE_${index}`
  const position = (x: number, y: number) => ({
    schX: x, schY: schY + y, schSheetName: sheet, schSectionName: section,
  })
  const bottom = (x: number, y: number) => ({
    pcbX: Math.sign(pcbX) * x, pcbY: Math.sign(pcbY) * y, layer: "bottom" as const,
  })
  const pin = (suffix: string) => `P${index}_${suffix}`
  const forcePlus = pin("FP")
  const sensePlus = pin("SP")
  const senseMinus = pin("SN")
  const forceMinus = pin("FN")
  const component = `R${index}`
  return <>
    <ProbeHeader name={`J${index}`} {...position(-11, 0)} pcbX={pcbX} pcbY={pcbY}
      schPinArrangement={{ rightSide: [1, 2, 3, 4] }} schWidth={2.2}
      connections={{ pin1: `net.${forcePlus}`, pin2: `net.${sensePlus}`,
        pin3: `net.${senseMinus}`, pin4: `net.${forceMinus}` }} />
    <EsdArray name={`D${index}`} {...position(-6.5, 2.4)}
      pcbX={pcbX + Math.sign(pcbX) * 1.5} pcbY={Math.sign(pcbY) * 4.25}
      signals={[forcePlus, sensePlus, senseMinus, forceMinus]} />

    <Res name={`${component}1`} part={pt100 ? "pt100Feed" : "ntc"} {...position(-4, 0.9)} {...bottom(11.4, 3.7)} a="EXC" b={forcePlus} />
    <Res name={`${component}2`} part={pt100 ? "pt100Return" : "link"} {...position(-4, -2.5)} {...bottom(14.75, 5.2)} pcbRotation={index === 3 ? 180 : 0} a={forceMinus} b="GND" />
    <Res name={`${component}3`} part="bias" {...position(-1.5, 2.7)} {...bottom(11.4, 2)} a="EXC" b={sensePlus} />
    <Res name={`${component}4`} part="bias" {...position(-2.4, -1.6)} {...bottom(8.2, 3.7)} pcbRotation={pcbX < 0 ? 180 : 0} a="EXC" b={senseMinus} />

    <Res name={`${component}5`} part="series" {...position(4, 1.5)} {...bottom(5, 3.7)} pcbRotation={pcbX < 0 ? 180 : 0} a={sensePlus} b={pin("P")} />
    <Res name={`${component}6`} part="series" {...position(4, -0.2)} {...bottom(8.2, 2)} a={senseMinus} b={pin("S")} />
    <Res name={`${component}7`} part="series" {...position(4, -2)} {...bottom(5, 2)} a={forceMinus} b={pin("R")} />
    <Cap name={`C${index}1`} part="filter" {...position(8, 0.8)} {...bottom(1.8, 3.7)} a={pin("P")} />
    <Cap name={`C${index}2`} part="filter" {...position(11.5, 0.8)} {...bottom(1.8, 2)} a={pin("N")} />
    <group schSheetName={sheet}>
      <schematictext schX={-12} schY={schY - 1.25} anchor="left" fontSize={0.25} text="1 FORCE+ · 2 SENSE+" />
      <schematictext schX={-12} schY={schY - 1.7} anchor="left" fontSize={0.25} text="3 SENSE− · 4 FORCE−" />
      <schematictext schX={3} schY={schY - 3.55} anchor="left" fontSize={0.3}
        text={pt100
          ? `PT100 fitted · NTC uses R${index}1 = 10 kΩ, R${index}2 = 0 Ω`
          : `PT100 population · R${index}1 = 4.42 kΩ, R${index}2 = 2.00 kΩ`} />
    </group>
  </>
}
