import { Fragment } from "react"

// Bourns SRP1265A series recommended land pattern, viewed from the top.
export const powerInductor = <footprint>
  <smtpad portHints={["pin1"]} shape="rect" pcbX={-5.55} pcbY={0} width={3.1} height={5} />
  <smtpad portHints={["pin2"]} shape="rect" pcbX={5.55} pcbY={0} width={3.1} height={5} />
  <courtyardrect width={14.6} height={13.1} />
</footprint>

// JST PAD B20B-PADSS-1F mating and board-layout drawing. Odd and even
// rows each run from circuit 1/2 at the marked end to circuit 19/20.
export const pad20 = <footprint insertionDirection="from_above">
  {Array.from({ length: 20 }, (_, i) => (
    <Fragment key={i}><platedhole portHints={[`pin${i + 1}`]} pcbX={-9 + 2 * Math.floor(i / 2)}
      pcbY={i % 2 === 0 ? 1 : -1} shape="circle" outerDiameter={1.5} holeDiameter={0.8} /></Fragment>
  ))}
  <hole pcbX={-10.3} pcbY={3.5} diameter={1.3} />
  <courtyardrect width={22.5} height={10} />
  <silkscreencircle pcbX={-9} pcbY={2.1} radius={0.25} />
</footprint>

// Sunlord SWPA8040S recommended copper lands.
export const buckInductor = <footprint>
  <smtpad portHints={["pin1"]} shape="rect" pcbX={-3} pcbY={0} width={2.2} height={7.5} />
  <smtpad portHints={["pin2"]} shape="rect" pcbX={3} pcbY={0} width={2.2} height={7.5} />
  <courtyardrect width={8.8} height={8.8} />
</footprint>
