import { CL10C150JB8NNNC } from "../../imports/CL10C150JB8NNNC"
import { CC0603KRX7R8BB105 } from "../../imports/CC0603KRX7R8BB105"
import { CC0805KKX7R9BB225 } from "../../imports/CC0805KKX7R9BB225"
import { CL21A106KAYNNNE } from "../../imports/CL21A106KAYNNNE"
import { Capacitor100nF0402 } from "../../src/parts/capacitor-100nf-0402"

const resistorCodes = {
  "22": ["0603WAF220JT5E", "C23345"],
  "27": ["0603WAF270JT5E", "C25190"],
  "33": ["0603WAF330JT5E", "C23140"],
  "1k": ["0603WAF1001T5E", "C21190"],
  "2.2k": ["0603WAF2201T5E", "C4190"],
  "5.1k": ["0603WAF5101T5E", "C23186"],
  "10k": ["0603WAF1002T5E", "C25804"],
  "30k": ["0603WAF3002T5E", "C22984"],
  "100k": ["0603WAF1003T5E", "C25803"],
} as const

const capacitors = {
  "15pF": CL10C150JB8NNNC,
  "100nF": Capacitor100nF0402,
  "1uF": CC0603KRX7R8BB105,
  "2.2uF": CC0805KKX7R9BB225,
  "10uF": CL21A106KAYNNNE,
}

type Placement = {
  name: string
  schSheetName: string
  schSectionName?: string
  sch: readonly [number, number]
  pcb: readonly [number, number]
  pcbRotation?: number
  layer?: "top" | "bottom"
}

export function R({ name, value, from, to, schSheetName, schSectionName, sch, pcb, pcbRotation, vertical, layer }: Placement & {
  value: keyof typeof resistorCodes
  from: string
  to: string
  vertical?: boolean
}) {
  const [mpn, code] = resistorCodes[value]
  return <resistor name={name} resistance={value} footprint="0603"
    manufacturerPartNumber={mpn} supplierPartNumbers={{ jlcpcb: [code] }}
    schSheetName={schSheetName} schSectionName={schSectionName} schX={sch[0]} schY={sch[1]} schRotation={vertical ? 270 : 0}
    pcbX={pcb[0]} pcbY={pcb[1]} pcbRotation={pcbRotation} layer={layer} connections={{ pin1: `net.${from}`, pin2: `net.${to}` }} />
}

export function C({ name, value, net, schSheetName, sch, pcb, pcbRotation, layer }: Placement & {
  value: keyof typeof capacitors
  net: string
}) {
  const Capacitor = capacitors[value]
  return <Capacitor name={name} schSheetName={schSheetName}
    schX={sch[0]} schY={sch[1]} schRotation={270} pcbX={pcb[0]} pcbY={pcb[1]} pcbRotation={pcbRotation} layer={layer}
    connections={{ pin1: `net.${net}`, pin2: "net.GND" }} />
}
