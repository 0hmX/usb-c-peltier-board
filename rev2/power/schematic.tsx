import { Fragment, type ComponentType, type ReactNode } from "react"
import type { ChipProps } from "@tscircuit/props"
import placementData from "./placement.json"

const placement: Record<string, number[]> = placementData

type Stock = { jlc: string; mpn?: string }
type Package = Stock & {
  footprint?: ChipProps["footprint"]
  Native?: ComponentType<Omit<ChipProps, "pinLabels" | "schPinArrangement" | "connections" | "noConnect">>
  pins: string
  left?: number
}
type Part = {
  name: string
  nets: readonly (string | null)[]
  kind: "chip" | "resistor" | "capacitor" | "inductor" | "diode" | "fuse" | "testpoint" | "jumper"
  part: Stock
  footprint?: ChipProps["footprint"]
  pkg?: Package
  value?: string
  polarized?: boolean
  schX?: number
  schY?: number
}
type Section = { title: string; rows: Part[][] }

export const section = (title: string, ...rows: Part[][]): Section => ({ title, rows })

export function ic(name: string, pkg: Package, ...nets: (string | null)[]): Part {
  if (nets.length !== pkg.pins.split(" ").length) throw new Error(`${name}: pin count differs from package`)
  return { name, kind: "chip", pkg, part: pkg, nets, footprint: pkg.footprint }
}

export function passive(
  kind: "resistor" | "capacitor" | "inductor" | "fuse",
  name: string, value: string, a: string, b: string, jlc: string,
  footprint: ChipProps["footprint"] = "0603",
): Part {
  return { kind, name, value, nets: [a, b], part: { jlc }, footprint }
}

export const r = (name: string, value: string, a: string, b: string, jlc: string, footprint?: ChipProps["footprint"]) =>
  passive("resistor", `R_${name}`, value, a, b, jlc, footprint)
export const c = (name: string, value: string, a: string, b = "GND", jlc = "C14663", footprint?: ChipProps["footprint"]) =>
  passive("capacitor", `C_${name}`, value, a, b, jlc, footprint)

export const d = (name: string, anode: string, cathode: string, jlc: string, footprint: string): Part =>
  ({ name: `D_${name}`, kind: "diode", nets: [cathode, anode], part: { jlc }, footprint })

export const tp = (name: string, net: string): Part =>
  ({ name: `TP_${name}`, kind: "testpoint", nets: [net], part: { jlc: "" } })

export const jumper = (name: string, a: string, b: string): Part =>
  ({ name: `JP_${name}`, kind: "jumper", nets: [a, b], part: { jlc: "" } })

function PartSymbol({ p, name, sheet, section, x, y }: {
  p: Part; name: string; sheet: string; section: string; x: number; y: number
}) {
  const [pcbX, pcbY, pcbRotation, bottom] = placement[name] ?? []
  const props = {
    pcbX, pcbY, pcbRotation, layer: bottom ? "bottom" as const : "top" as const,
    name, schSheetName: sheet, schSectionName: section, schX: p.schX ?? x, schY: p.schY ?? y,
    supplierPartNumbers: p.part.jlc ? { jlcpcb: [p.part.jlc] } : undefined,
    manufacturerPartNumber: p.part.mpn,
  }

  const [first, second] = p.nets
  const isRail = (net: string | null | undefined) => net !== null && net !== undefined &&
    /^(VBUS_|BIAS_12V$|FAN_12V$|AUX_5V$|LOGIC_3V3$|PD_5V$|PD_1V8$|DUMP_5V$)/.test(net)
  const rotation = second === "GND" || isRail(first) ? 270 :
    first === "GND" || isRail(second) ? 90 : undefined
  switch (p.kind) {
    case "chip": {
      const pkg = p.pkg!
      const labels = pkg.pins.split(" ")
      const pins = labels.map((_, i) => `pin${i + 1}`)
      const left = pkg.left ?? Math.ceil(labels.length / 2)
      const Chip = pkg.Native ?? "chip"
      return <Chip {...props} {...(pkg.footprint ? { footprint: pkg.footprint } : {})}
        pinLabels={Object.fromEntries(pins.map((pin, i) => [pin, labels[i]]))}
        pinAttributes={Object.fromEntries(pins.flatMap((pin, i) => p.nets[i] ? [[pin, {
          mustBeConnected: true,
          requiresGround: labels[i] === "GND" || labels[i] === "PGND" || labels[i] === "VSS" ||
            labels[i] === "RGND" || labels[i] === "EP",
          requiresPower: ["VCC", "VDD", "VS", "VIN", "IN_SYS"].includes(labels[i]) &&
            !(labels[i] === "VCC" && pkg.mpn === "LMR36510ADDAR"),
        }]] : []))}
        schPinArrangement={{ leftSide: pins.slice(0, left), rightSide: pins.slice(left).reverse() }}
        noConnect={pins.filter((_, i) => p.nets[i] === null)}
      />
    }
    case "resistor":
      return <resistor {...props} footprint={p.footprint} schRotation={rotation} resistance={p.value!} />
    case "capacitor":
      return <capacitor {...props} footprint={p.footprint} schRotation={rotation ?? 270} capacitance={p.value!} polarized={p.polarized} />
    case "inductor":
      return <inductor {...props} footprint={p.footprint} schRotation={rotation} inductance={p.value!} />
    case "fuse":
      return <fuse {...props} footprint={p.footprint} schRotation={rotation} currentRating={p.value!} />
    case "diode":
      return <diode {...props} footprint={p.footprint}
        schRotation={rotation === undefined ? 180 : (rotation + 180) % 360}
        pinLabels={{ pin1: ["cathode", "neg"], pin2: ["anode", "pos"] }} />
    case "testpoint":
      return <testpoint {...props} footprintVariant="pad" padDiameter={1.2} doNotPlace />
    case "jumper":
      return <solderjumper {...props} footprint="solderjumper2" bridged={false} doNotPlace />
  }
}

// Each terminal is labelled at its symbol. This keeps the inter-sheet names visible
// and avoids global buses obscuring the analog and power blocks.
function TerminalLabels({ part, name }: { part: Part; name: string }) {
  return part.nets.map((net, i) => net && (
    <Fragment key={i}><netlabel net={net} connectsTo={`.${name} > .pin${i + 1}`} inline /></Fragment>
  ))
}

function rowHeight(row: Part[]) {
  return Math.max(3.1, ...row.map(({ pkg, nets }) => pkg
    ? Math.max(pkg.left ?? Math.ceil(nets.length / 2), nets.length - (pkg.left ?? Math.ceil(nets.length / 2))) * 0.24 + 1.65
    : 3.1))
}

export function Sheet({ name, title, index, prefix = "", sections }: {
  name: string; title: string; index: number; prefix?: string; sections: Section[]
}) {
  let top = 0
  const headings: ReactNode[] = []
  const children = sections.map(({ title, rows }, i) => {
    headings.push(<Fragment key={title}>
      <schematictext text={title} schX={-19} schY={top} fontSize={0.38} anchor="left" color="#154259" />
    </Fragment>)
    top -= 0.6
    const id = `${name}_${i + 1}`
    const content: ReactNode[] = []
    for (const row of rows) {
      const height = rowHeight(row)
      const y = top - height / 2
      const stride = row.length <= 5 ? 8 : 40 / row.length
      row.forEach((part, column) => {
        const ref = prefix ? `${prefix}_${part.name}` : part.name
        content.push(<Fragment key={ref}>
          <PartSymbol p={part} name={ref} sheet={name} section={id} x={-17 + column * stride} y={y} />
          <TerminalLabels part={part} name={ref} />
        </Fragment>)
      })
      top -= height
    }
    top -= 0.8
    return <Fragment key={id}>
      <schematicsection name={id} displayName={title} />
      {content}
    </Fragment>
  })
  return <>
    <schematicsheet name={name} displayName={title} sheetIndex={index} sheetSize="ANSI_B">
      {headings}
    </schematicsheet>
    {children}
  </>
}
