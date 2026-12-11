import { beforeAll, expect, test } from "bun:test"
import { glyphWidthRatio } from "@tscircuit/alphabet"
import { assemblyReferenceSvg } from "../scripts/helpers/assembly-reference-svg"
import { boardMounts } from "../src/board/board-outline"
import { boardFixture, FIXTURE_RENDER_TIMEOUT, productionGerberFixture } from "./fixtures"
import { findPcbPart } from "./helpers/find-pcb-part"
import { boardEdgeGap } from "./helpers/board-edge-gap"
import { box } from "./helpers/box"
import { boxGap } from "./helpers/box-gap"
import { gerberTextBlocks, readGerber, strokeToOpening } from "./helpers/gerber-legend"
import type { Opening, P } from "./helpers/gerber-legend/types"

let board: Awaited<ReturnType<typeof boardFixture>>
beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

const testPointLabels = {
  TP_SWCLK: "CLK", TP_SWDIO: "DIO", TP_RUN: "RST", TP_BOOTSEL: "BOOT",
  TP_GND: "GND", TP_5V: "5V", TP_3V3: "3V3", TP_SCL: "SCL", TP_SDA: "SDA",
}
const distance = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)

test("each debug legend is adjacent to its own pad and closer to it than any other exposed pad", () => {
  const text = board.db.pcb_silkscreen_text.list().filter(label => label.layer === "top")
  const topPads = [
    ...board.db.pcb_smtpad.list().filter(pad => pad.layer === "top"),
    ...board.db.pcb_plated_hole.list(),
  ].flatMap(pad => "x" in pad ? [pad] : [])
  const misplaced = Object.entries(testPointLabels).flatMap(([name, legend]) => {
    const part = findPcbPart(board, name)!
    const ownPads = topPads.filter(pad => pad.pcb_component_id === part.pcb_component_id)
    if (ownPads.length !== 1) return [`${name}: expected one exposed pad, found ${ownPads.length}`]
    const labels = text.filter(item => item.text === legend)
    if (labels.length !== 1) return [`${name}: expected one ${legend} legend, found ${labels.length}`]
    const label = labels[0]!.anchor_position
    const ownPad = ownPads[0]!
    const ownGap = distance(label, ownPad)
    return ownGap <= 3 && topPads.every(pad => pad === ownPad || ownGap < distance(label, pad))
      ? [] : [`${name}: ${ownGap.toFixed(2)} mm from ${legend}`]
  })
  expect(misplaced).toEqual([])
})

test("the top and bottom legend identify bring-up components", () => {
  const text = board.db.pcb_silkscreen_text.list()
  const missing = ["U_PD", "U_MCU", "L_OUT", "Q_INPUT", "U_PROGRAM_OVP", "Q_TEC_B_HIGH"].filter(name => {
    const part = findPcbPart(board, name)!
    return !text.some(label => label.text === name && label.layer === part.layer)
  })
  expect(missing).toEqual([])
})

test("assembly drawings label unsilkscreened parts on the correct side", () => {
  const json = board.getCircuitJson()
  const top = assemblyReferenceSvg(json, "top")
  const bottom = assemblyReferenceSvg(json, "bottom")
  for (const name of ["R_SENSE", "U_PD_EFUSE", "Q_TEC_A_HIGH"]) {
    const side = findPcbPart(board, name)!.layer
    expect(side === "top" ? top : bottom).toContain(`>${name}</text>`)
    expect(side === "top" ? bottom : top).not.toContain(`>${name}</text>`)
  }
})

test("same-side silkscreen text boxes have at least 0.30 mm between them", () => {
  // Board legends are single lines with centered anchors.
  const labels = board.db.pcb_silkscreen_text.list().map(label => {
    const width = label.text.length * label.font_size * glyphWidthRatio
    const height = label.font_size
    const angle = (label.ccw_rotation ?? 0) * Math.PI / 180
    const cos = Math.abs(Math.cos(angle))
    const sin = Math.abs(Math.sin(angle))
    return {
      ...label,
      bounds: box(label.anchor_position, {
        width: width * cos + height * sin,
        height: width * sin + height * cos,
      }),
    }
  })
  const crowded = labels.flatMap((label, index) => labels.slice(index + 1)
    .filter(other => other.layer === label.layer && boxGap(label.bounds, other.bounds) < 0.3 - 1e-6)
    .map(other => `${label.layer}: ${label.text} / ${other.text}`))
  expect(crowded).toEqual([])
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
    const text = gerberTextBlocks(read(`${side}_SilkScreen.gbr`), labels)
    const { openings } = readGerber(read(`${side}_Mask.gbr`))
    const priorText: Opening[] = []
    for (const [index, label] of labels.entries()) {
      const strokes = text[index]!
      const hazards = {
        "board edge": strokes.some(stroke =>
          Math.min(boardEdgeGap(board, stroke.a), boardEdgeGap(board, stroke.b)) - stroke.r < 0.4 - 1e-6),
        "pad opening": strokes.some(stroke => openings.some(opening => strokeToOpening(stroke, opening) < 0.15 - 1e-6)),
        via: strokes.some(stroke => vias.some(via => strokeToOpening(stroke, via) === 0)),
        "other text": strokes.some(stroke => priorText.some(other => strokeToOpening(stroke, other) === 0)),
        "mounting keepout": strokes.some(stroke => keepouts.some(keepout => strokeToOpening(stroke, keepout) === 0)),
      }
      priorText.push(...strokes.map(stroke => ({ kind: "disk" as const, ...stroke })))
      if (!strokes.length) defects.push(`${layer} ${label.text}: missing ink`)
      for (const [hazard, collision] of Object.entries(hazards)) {
        if (collision) defects.push(`${layer} ${label.text}: ${hazard}`)
      }
    }
  }
  expect(defects).toEqual([])
}, FIXTURE_RENDER_TIMEOUT)
