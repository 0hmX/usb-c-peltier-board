// Minimal RS-274X reader for legend checks: silkscreen strokes against the
// solder-mask openings and the board edge, in fabricated millimetres.
import { rectangularOpening } from "./rectangular-opening"
import { pillOpening } from "./pill-opening"
import type { Opening, P, Stroke } from "./types"

type ApertureCode = string

export function readGerber(file: string) {
  const apertures = new Map<ApertureCode, (at: P) => Opening>()
  for (const [, code, kind, dimensions] of file.matchAll(/%ADD(\d+)([A-Z]+),?([^*]*)\*%/g)) {
    const v = (dimensions ?? "").split("X").map(Number)
    if (kind === "C") apertures.set(code!, at => ({ kind: "disk", a: at, b: at, r: v[0]! / 2 }))
    else if (kind === "R") apertures.set(code!, rectangularOpening(v[0]!, v[1]!))
    else if (kind === "O" || kind === "HORZPILL" || kind === "VERTPILL") apertures.set(code!, pillOpening(v[0]!, v[1]!))
    else if (kind === "ROUNDRECT") apertures.set(code!, at => ({ kind: "poly", r: v[0]!,
      points: [0, 1, 2, 3].map(i => ({ x: at.x + v[1 + 2 * i]!, y: at.y + v[2 + 2 * i]! })) }))
    else throw new Error(`Unsupported aperture ${kind}`)
  }
  const openings: Opening[] = [], strokes: Stroke[] = []
  let aperture = "", at: P = { x: 0, y: 0 }, region: P[] | undefined
  for (const [, command] of file.matchAll(/^([^%][^*]*)\*$/gm)) {
    if (command === "G36") { region = []; continue }
    if (command === "G37") { if (region?.length) openings.push({ kind: "poly", r: 0, points: region }); region = undefined; continue }
    const select = /^D(\d{2,})$/.exec(command!)
    if (select && Number(select[1]) >= 10) { aperture = select[1]!; continue }
    const op = /^X(-?\d+)Y(-?\d+)D0([123])$/.exec(command!)
    if (!op) continue
    const next = { x: Number(op[1]) / 1e6, y: Number(op[2]) / 1e6 }
    if (region) { if (op[3] === "1" || !region.length) region.push(next) }
    else if (op[3] === "3") openings.push(apertures.get(aperture)!(next))
    else if (op[3] === "1") {
      const shape = apertures.get(aperture)!({ x: 0, y: 0 })
      if (shape.kind !== "disk") throw new Error("Legend strokes must use round apertures")
      strokes.push({ a: at, b: next, r: shape.r })
    }
    at = next
  }
  return { openings, strokes }
}
