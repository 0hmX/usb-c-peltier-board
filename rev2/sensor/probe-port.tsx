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
  const underHeader = (x: number, y: number, pcbRotation = 0) => ({
    pcbX: pcbX + x, pcbY: pcbY + y, pcbRotation, layer: "bottom" as const,
  })
  const filters = [
    { plus: [-10.9, 1.45, 270], minus: [-12.45, 2.25, 270] },
    { plus: [-13.95, 2.25, 270], minus: [-15.5, 2.65, 270] },
    { plus: [6.35, 1.45, 270], minus: [4.8, 2.25, 270] },
    { plus: [3.3, 2.25, 270], minus: [1.75, 2.65, 270] },
  ][index - 1]!
  const atFilter = ([x, y, rotation]: number[]) => ({
    pcbX: x!, pcbY: y!, pcbRotation: rotation!, layer: "bottom" as const,
  })
  const pin = (suffix: string) => `P${index}_${suffix}`
  const forcePlus = pin("FP")
  const sensePlus = pin("SP")
  const senseMinus = pin("SN")
  const forceMinus = pin("FN")
  const component = `R${index}`
  return <>
    <ProbeHeader name={`J${index}`} {...position(-11, 0)} pcbX={pcbX} pcbY={pcbY} pcbRotation={270}
      schPinArrangement={{ rightSide: [1, 2, 3, 4] }} schWidth={2.2}
      connections={{ pin1: `net.${forcePlus}`, pin2: `net.${sensePlus}`,
        pin3: `net.${senseMinus}`, pin4: `net.${forceMinus}` }} />
    <EsdArray name={`D${index}`} {...position(-6.5, 2.4)}
      pcbX={pcbX + 2.1} pcbY={pcbY - 0.4} pcbRotation={270} layer="bottom"
      signals={[forcePlus, sensePlus, senseMinus, forceMinus]} />

    <Res name={`${component}1`} part={pt100 ? "pt100Feed" : "ntc"} {...position(-4, 0.9)} {...underHeader(2.45, -4.55, 90)} a="EXC" b={forcePlus} />
    <Res name={`${component}2`} part={pt100 ? "pt100Return" : "link"} {...position(-4, -2.5)} {...underHeader(-2.35, 3.8, 270)} a={forceMinus} b="GND" />
    <Res name={`${component}3`} part="bias" {...position(-1.5, 2.7)} {...underHeader(-2.45, -1.25)} a="EXC" b={sensePlus} />
    <Res name={`${component}4`} part="bias" {...position(-2.4, -1.6)} {...underHeader(-2.45, 1.25)} a="EXC" b={senseMinus} />

    <Res name={`${component}5`} part="series" {...position(4, 1.5)} {...underHeader(2.7, 2.7, 270)} a={sensePlus} b={pin("P")} />
    <Res name={`${component}6`} part="series" {...position(4, -0.2)} {...underHeader([-0.3, -1.35, -3.7, -0.3][index - 1]!, index === 3 ? 6.2 : 7.05, index === 3 ? 0 : 90)} a={senseMinus} b={pin("S")} />
    <Res name={`${component}7`} part="series" {...position(4, -2)} {...underHeader(4.55, 3.95, 270)} a={forceMinus} b={pin("R")} />
    <Cap name={`C${index}1`} part="filter" {...position(8, 0.8)} {...atFilter(filters.plus)} a={pin("P")} />
    <Cap name={`C${index}2`} part="filter" {...position(11.5, 0.8)} {...atFilter(filters.minus)} a={pin("N")} />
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
