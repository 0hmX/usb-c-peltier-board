import { Fragment } from "react"
import type { ChipProps } from "@tscircuit/props"

const qwiicPins = { pin1: "GND", pin2: "V3V3", pin3: "SDA", pin4: "SCL" } as const

export function QwiicHeader(props: ChipProps<typeof qwiicPins>) {
  return <chip {...props} pinLabels={qwiicPins} manufacturerPartNumber="SM04B-SRSS-TB(LF)(SN)"
    supplierPartNumbers={{ jlcpcb: ["C160404"] }} schWidth={1.45}
    connections={{ pin1: "net.GND", pin2: "net.V3V3", pin3: "net.SDA", pin4: "net.SCL" }}
    cadModel={{
      objUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C160404.obj?uuid=96ff162c26934a308e7bbf01d083d593",
      stepUrl: "https://modelcdn.tscircuit.com/easyeda_models/assets/C160404.step?uuid=96ff162c26934a308e7bbf01d083d593",
      modelOriginPosition: { x: 1.5, y: 0.2875033, z: -0.01 },
    }}
    footprint={<footprint insertionDirection="from_bottom">
      {/* C160404 pads. Mating opening is on the negative-Y edge. */}
      {[-1.5, -0.5, 0.5, 1.5].map((x, i) =>
        <Fragment key={i}><smtpad portHints={[`pin${i + 1}`]} pcbX={x} pcbY={2} width={0.6} height={1.55} shape="rect" /></Fragment>)}
      {[-2.8, 2.8].map((x, i) =>
        <Fragment key={x}><smtpad portHints={[`mount${i + 1}`]} pcbX={x} pcbY={-1.875} width={1.2} height={1.8} shape="rect" /></Fragment>)}
      <silkscreenrect width={6} height={4.8} strokeWidth={0.15} />
      <silkscreencircle pcbX={-2.5} pcbY={1.4} radius={0.13} />
      <courtyardrect width={7.3} height={6.05} />
    </footprint>} />
}

export function Ads1219Footprint() {
  // RTE land pattern, with each row numbered counterclockwise from pin 1.
  const offsets = [0.75, 0.25, -0.25, -0.75]
  return <footprint>
    {offsets.map((offset, i) => <Fragment key={i}><smtpad portHints={[`pin${i + 1}`]}
      pcbX={-1.5} pcbY={offset} width={0.85} height={0.28} shape="rect" /></Fragment>)}
    {offsets.map((offset, i) => <Fragment key={i}><smtpad portHints={[`pin${i + 5}`]}
      pcbX={-offset} pcbY={-1.5} width={0.28} height={0.85} shape="rect" /></Fragment>)}
    {offsets.map((offset, i) => <Fragment key={i}><smtpad portHints={[`pin${i + 9}`]}
      pcbX={1.5} pcbY={-offset} width={0.85} height={0.28} shape="rect" /></Fragment>)}
    {offsets.map((offset, i) => <Fragment key={i}><smtpad portHints={[`pin${i + 13}`]}
      pcbX={offset} pcbY={1.5} width={0.28} height={0.85} shape="rect" /></Fragment>)}
    <smtpad portHints={["pin17"]} pcbX={0} pcbY={0} width={1.68} height={1.68} shape="rect" />
    <silkscreencircle pcbX={-2.1} pcbY={1.22} radius={0.13} />
    <courtyardrect width={4.35} height={4.35} />
  </footprint>
}

export function EsdFootprint() {
  const offsets = [-1, -0.5, 0, 0.5, 1]
  return <footprint>
    {offsets.map((x, i) => <Fragment key={i}><smtpad portHints={[`pin${i + 1}`]}
      pcbX={x} pcbY={-0.4} width={i === 2 ? 0.4 : 0.2} height={0.565} shape="rect" /></Fragment>)}
    {offsets.map((x, i) => <Fragment key={i}><smtpad portHints={[`pin${10 - i}`]}
      pcbX={x} pcbY={0.4} width={i === 2 ? 0.4 : 0.2} height={0.565} shape="rect" /></Fragment>)}
    <silkscreencircle pcbX={-1} pcbY={-1} radius={0.1} />
    <courtyardrect width={3} height={1.865} />
  </footprint>
}

export function LeadedFootprint({ part }: { part: "TCA9537" | "TMUX1574" }) {
  // C3194597 and C2673443 copper land dimensions, with pin 1 at upper left.
  const gpio = part === "TCA9537"
  const row = gpio ? 5 : 8
  const pitch = gpio ? 0.5 : 0.65
  const separation = gpio ? 4.7 : 5.7315
  const length = gpio ? 1.3 : 1.7315
  const width = gpio ? 0.3 : 0.343
  return <footprint>
    {Array.from({ length: row }, (_, i) => {
      const y = ((row - 1) / 2 - i) * pitch
      return <Fragment key={i}>
        <smtpad portHints={[`pin${i + 1}`]} pcbX={-separation / 2} pcbY={y}
          width={length} height={width} shape="rect" />
        <smtpad portHints={[`pin${2 * row - i}`]} pcbX={separation / 2} pcbY={y}
          width={length} height={width} shape="rect" />
      </Fragment>
    })}
    <silkscreencircle pcbX={-1.35} pcbY={((row - 1) / 2) * pitch} radius={0.13} />
    <courtyardrect width={gpio ? 6.5 : 7.963} height={gpio ? 3.5 : 5.5} />
  </footprint>
}
