// Minimal RS-274X reader for legend checks: silkscreen strokes against the
// solder-mask openings and the board edge, in fabricated millimetres.
type P = { x: number; y: number }
type Opening = { kind: "disk"; a: P; b: P; r: number } | { kind: "poly"; points: P[]; r: number }
export type Stroke = { a: P; b: P; r: number }

const sub = (a: P, b: P) => ({ x: a.x - b.x, y: a.y - b.y })
const cross = (a: P, b: P) => a.x * b.y - a.y * b.x
function pointSegment(p: P, a: P, b: P) {
  const d = sub(b, a), l = d.x * d.x + d.y * d.y
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / l)) : 0
  return Math.hypot(p.x - a.x - t * d.x, p.y - a.y - t * d.y)
}
function segmentSegment(a: P, b: P, c: P, d: P) {
  const d1 = cross(sub(b, a), sub(c, a)), d2 = cross(sub(b, a), sub(d, a))
  const d3 = cross(sub(d, c), sub(a, c)), d4 = cross(sub(d, c), sub(b, c))
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0
  return Math.min(pointSegment(a, c, d), pointSegment(b, c, d), pointSegment(c, a, b), pointSegment(d, a, b))
}
function inside(p: P, points: P[]) {
  let c = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!, b = points[j]!
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

export function readGerber(file: string) {
  const apertures = new Map<string, (at: P) => Opening>()
  for (const [, code, kind, params] of file.matchAll(/%ADD(\d+)([A-Z]+),?([^*]*)\*%/g)) {
    const v = (params ?? "").split("X").map(Number)
    const rect = (w: number, h: number, r = 0) => (at: P): Opening => ({ kind: "poly", r, points: [
      { x: at.x - w / 2, y: at.y - h / 2 }, { x: at.x + w / 2, y: at.y - h / 2 },
      { x: at.x + w / 2, y: at.y + h / 2 }, { x: at.x - w / 2, y: at.y + h / 2 }] })
    const pill = (w: number, h: number) => (at: P): Opening => w >= h
      ? { kind: "disk", r: h / 2, a: { x: at.x - (w - h) / 2, y: at.y }, b: { x: at.x + (w - h) / 2, y: at.y } }
      : { kind: "disk", r: w / 2, a: { x: at.x, y: at.y - (h - w) / 2 }, b: { x: at.x, y: at.y + (h - w) / 2 } }
    if (kind === "C") apertures.set(code!, at => ({ kind: "disk", a: at, b: at, r: v[0]! / 2 }))
    else if (kind === "R") apertures.set(code!, rect(v[0]!, v[1]!))
    else if (kind === "O" || kind === "HORZPILL" || kind === "VERTPILL") apertures.set(code!, pill(v[0]!, v[1]!))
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

/** Edge-to-edge distance from an inked stroke to a mask opening; negative overlaps are reported as 0. */
export function strokeToOpening(s: Stroke, o: Opening) {
  if (o.kind === "disk") return Math.max(0, segmentSegment(s.a, s.b, o.a, o.b) - o.r - s.r)
  if (inside(s.a, o.points) || inside(s.b, o.points)) return 0
  const edge = o.points.reduce((min, p, i) =>
    Math.min(min, segmentSegment(s.a, s.b, p, o.points[(i + 1) % o.points.length]!)), Infinity)
  return Math.max(0, edge - o.r - s.r)
}
