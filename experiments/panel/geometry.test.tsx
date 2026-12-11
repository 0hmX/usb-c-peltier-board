import { expect, test } from "bun:test"
import { Circuit } from "tscircuit"
import Rev2Panel from "./rev2-panel"
import VScoreRepro from "./v-score-repro"

test("the rev-2 placeholders share a tab-routed panel and NPTH perforation geometry", async () => {
  const circuit = new Circuit()
  circuit.add(<Rev2Panel />)
  await circuit.renderUntilSettled()

  const [panel] = circuit.db.pcb_panel.list()
  expect(circuit.db.pcb_panel.list()).toHaveLength(1)
  expect(panel).toMatchObject({ width: 118, height: 78, center: { x: 0, y: 0 } })
  const boards = circuit.db.pcb_board.list()
  expect(boards.map(({ center, width, height }) => [center.x, center.y, width, height])).toEqual([
    [-29.5, 0, 45, 60],
    [15, 0, 40, 40],
    [44.5, 0, 15, 40],
  ])

  const cutouts = circuit.db.pcb_cutout.list()
  expect(cutouts).toHaveLength(24)
  expect(cutouts.every((cutout) => cutout.pcb_panel_id === panel.pcb_panel_id)).toBe(true)
  const bottomPowerSlots = cutouts
    .filter((cutout) => cutout.shape === "rect")
    .filter((cutout) => cutout.center.y === -30.75)
    .sort((a, b) => a.center.x - b.center.x)
  expect(bottomPowerSlots.map((slot) => slot.height)).toEqual([1.5, 1.5])
  const [left, right] = bottomPowerSlots
  // Narrowest part of the bridge, measured between the rounded ends at the slot centerline.
  expect(right.center.x - right.width / 2 - (left.center.x + left.width / 2)).toBe(3.75)

  const holes = circuit.db.pcb_hole.list().filter((hole) => "hole_diameter" in hole)
  expect(holes.filter((hole) => hole.hole_diameter === 2)).toHaveLength(4)
  const bites = holes.filter((hole) => hole.pcb_hole_id.startsWith("panel_mouse_bite_"))
  expect(bites).toHaveLength(80)
  expect([...new Set(bites.map((hole) => hole.hole_diameter))]).toEqual([0.675])

  // Both board-facing rows of the shared power/control tab, one on each board edge.
  for (const edge of [-7, -5]) {
    const row = bites.filter((hole) => hole.x === edge).map((hole) => hole.y).sort((a, b) => a - b)
    expect(row).toHaveLength(4)
    for (let i = 1; i < row.length; i++) {
      expect(row[i] - row[i - 1]).toBeCloseTo(1.0125, 6)
    }
  }
})

test("vScore on a zero-gap seam generates short fabrication note segments", async () => {
  const circuit = new Circuit()
  circuit.add(<VScoreRepro />)
  await circuit.renderUntilSettled()

  expect(circuit.db.pcb_hole.list()).toHaveLength(0)
  expect(circuit.db.pcb_cutout.list().length).toBeGreaterThan(0)
  const notes = circuit.db.pcb_fabrication_note_path.list()
  expect(notes).toHaveLength(8)
  expect(notes.every((note) => note.layer === "top")).toBe(true)
  const seamNotes = notes.filter(({ route }) => route.every(({ x }) => x === 0))
  expect(seamNotes.map(({ route }) => route.map(({ y }) => y))).toEqual([
    [-2.5, 2.5],
    [2.5, -2.5],
  ])
})
