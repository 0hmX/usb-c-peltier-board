import { beforeAll, expect, test } from "bun:test"
import { boardMounts } from "../src/board/board-outline"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { findPcbPart } from "./helpers/find-pcb-part"
import { boardEdgeGap } from "./helpers/board-edge-gap"
import { readGerber, strokeToOpening } from "./helpers/gerber-legend"
import type { Opening, P } from "./helpers/gerber-legend/types"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

const testPointLabels = {
  TP_SWCLK: "SWCLK", TP_SWDIO: "SWDIO", TP_RUN: "RST", TP_BOOTSEL: "BOOTSEL",
  TP_GND: "GND", TP_5V: "5V", TP_3V3: "3V3", TP_SCL: "SCL", TP_SDA: "SDA",
}
const distance = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)

test("each debug legend is adjacent to its own pad and closer to it than any other test pad", () => {
  const text = board.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
  const pads = Object.entries(testPointLabels).map(([name, legend]) => ({
    name, legend, at: findPcbPart(board, name)!.center,
  }))
  const misplaced = pads.flatMap(({ name, legend, at }) => {
    const labels = text.filter(item => item.text === legend)
    if (labels.length !== 1) return [`${name}: expected one ${legend} legend, found ${labels.length}`]
    const label = labels[0]!.anchor_position
    const ownGap = distance(label, at)
    return ownGap <= 3 && pads.every(other => other.name === name || ownGap < distance(label, other.at))
      ? [] : [`${name}: ${ownGap.toFixed(2)} mm from ${legend}`]
  })
  expect(misplaced).toEqual([])
})

test("the top and bottom legend identify bring-up components", () => {
  const text = board.db.pcb_silkscreen_text.list()
  const missing = ["U_PD", "U_MCU", "L_OUT", "Q_INPUT", "U_PD_EFUSE", "Q_TEC_A_HIGH"].filter(name => {
    const part = findPcbPart(board, name)!
    return !text.some(label => label.text === name && label.layer === part.layer)
  })
  expect(missing).toEqual([])
})

const disk = (at: P, r: number): Opening => ({ kind: "disk", a: at, b: at, r })

test("printed text clears pads, vias, mounting keepouts and the 0.4 mm edge margin on both sides", async () => {
  const { read } = await productionGerberFixture()
  const keepouts = boardMounts.map(([x, y]) => disk({ x, y }, 3.75))
  const vias = board.db.pcb_via.list().map(via => disk(via, via.outer_diameter / 2))
  const defects: string[] = []
  for (const [side, layer] of [["F", "top"], ["B", "bottom"]] as const) {
    const labels = board.db.pcb_silkscreen_text.list().filter(label => label.layer === layer)
    if (!labels.length) continue
    const gerber = read(`${side}_SilkScreen.gbr`)
    const header = gerber.split(/^D\d+\*$/m)[0]!
    // The exporter appends one aperture block per text label after the footprint outlines.
    const blocks = gerber.split(/^D(\d+)\*$/m).slice(-2 * labels.length)
    const { openings } = readGerber(read(`${side}_Mask.gbr`))
    for (const [index, label] of labels.entries()) {
      const { strokes } = readGerber(`${header}\nD${blocks[2 * index]}*\n${blocks[2 * index + 1]}`)
      const hazards = {
        "board edge": strokes.some(stroke =>
          Math.min(boardEdgeGap(board, stroke.a), boardEdgeGap(board, stroke.b)) - stroke.r < 0.4 - 1e-6),
        "pad opening": strokes.some(stroke => openings.some(opening => strokeToOpening(stroke, opening) < 0.15 - 1e-6)),
        via: strokes.some(stroke => vias.some(via => strokeToOpening(stroke, via) === 0)),
        "mounting keepout": strokes.some(stroke => keepouts.some(keepout => strokeToOpening(stroke, keepout) === 0)),
      }
      if (!strokes.length) defects.push(`${layer} ${label.text}: missing ink`)
      for (const [hazard, collision] of Object.entries(hazards)) {
        if (collision) defects.push(`${layer} ${label.text}: ${hazard}`)
      }
    }
  }
  expect(defects).toEqual([])
}, FIXTURE_RENDER_TIMEOUT)
