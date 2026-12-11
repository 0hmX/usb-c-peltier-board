import { EsdFootprint } from "./footprints"

type Placement = {
  name: string
  schX: number
  schY: number
  schSheetName: string
  schSectionName?: string
  schRotation?: number
  pcbX: number
  pcbY: number
  pcbRotation?: number
  layer?: "top" | "bottom"
}

const resistors = {
  ntc: ["10k", "PTFR0603B10K0P9", "C328421"],
  pt100Feed: ["4.42k", "TNPW06034K42BEEA", "C2075687"],
  pt100Return: ["2k", "PTFR0603B2K00V9", "C19684187"],
  link: ["0", "0603WAF0000T5E", "C21189"],
  bias: ["2.2M", "0603WAF2204T5E", "C22938"],
  series: ["1k", "0603WAF1001T5E", "C21190"],
  pull: ["4.7k", "0603WAF4701T5E", "C23162"],
  i2c: ["2.2k", "0603WAF2201T5E", "C4190"],
} as const

export function Res({ part, a, b, doNotPlace, ...placement }: Placement & {
  part: keyof typeof resistors
  a: string
  b: string
  doNotPlace?: boolean
}) {
  const [resistance, manufacturerPartNumber, jlcCode] = resistors[part]
  const schRotation = b === "V3V3" ? 90 : a === "EXC" || a === "V3V3" || b === "GND" ? 270 : 0
  return <resistor schRotation={schRotation} {...placement} resistance={resistance} footprint="0603"
    manufacturerPartNumber={manufacturerPartNumber} supplierPartNumbers={{ jlcpcb: [jlcCode] }}
    doNotPlace={doNotPlace} connections={{ pin1: `net.${a}`, pin2: `net.${b}` }} />
}

const capacitors = {
  filter: ["10nF", "0603B103K500NT", "C57112"],
  bypass: ["100nF", "CC0603KRX7R9BB104", "C14663"],
  analog: ["1uF", "CL10A105KB8NNNC", "C15849"],
  bulk: ["4.7uF", "CL10A475KO8NNNC", "C19666"],
} as const

export function Cap({ part, a, maxDecouplingTraceLength, ...placement }: Placement & {
  part: keyof typeof capacitors
  maxDecouplingTraceLength?: number
  a: string
}) {
  const [capacitance, manufacturerPartNumber, jlcCode] = capacitors[part]
  return <capacitor schRotation={270} {...placement} capacitance={capacitance} footprint="0603" maxDecouplingTraceLength={maxDecouplingTraceLength}
    manufacturerPartNumber={manufacturerPartNumber} supplierPartNumbers={{ jlcpcb: [jlcCode] }}
    connections={{ pin1: `net.${a}`, pin2: "net.GND" }} />
}

export function EsdArray({ signals, ...placement }: Placement & {
  signals: [string, string, string, string]
}) {
  return <chip {...placement} manufacturerPartNumber="TPD4E05U06DQAR"
    supplierPartNumbers={{ jlcpcb: ["C138714"] }}
    footprint={<EsdFootprint />}
    pinLabels={{ pin1: "IO1", pin2: "IO2", pin3: "GND1", pin4: "IO3", pin5: "IO4",
      pin6: "NC6", pin7: "NC7", pin8: "GND2", pin9: "NC9", pin10: "NC10" }}
    schPinArrangement={{ leftSide: [1, 2, 4, 5], rightSide: [6, 7, 9, 10], bottomSide: [3, 8] }}
    pinAttributes={{ pin1: { isPassive: true }, pin2: { isPassive: true }, pin3: { requiresGround: true },
      pin4: { isPassive: true }, pin5: { isPassive: true }, pin8: { requiresGround: true } }}
    noConnect={["NC6", "NC7", "NC9", "NC10"]}
    connections={{ pin1: `net.${signals[0]}`, pin2: `net.${signals[1]}`, pin3: "net.GND",
      pin4: `net.${signals[2]}`, pin5: `net.${signals[3]}`, pin8: "net.GND" }} />
}
