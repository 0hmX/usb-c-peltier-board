# Rev-2 breakaway panel spike

Use post-export tab routing for rev-2. Export the three modules separately from tscircuit, build a single customer panel in CAM, and review the routed outline and NPTH drills before requesting JLCPCB fabrication. Specify **Panel by Customer**, three distinct designs, and intact delivery. JLCPCB's standard panelization option duplicates one design. Its engineering service can review a custom layout, but its published default for dissimilar units supplied as a drawing is zero spacing. The reviewed production files should show the intended tabs and an intact panel. [JLCPCB panel ordering](https://jlcpcb.com/help/article/how-do-i-order-a-panel) · [Different designs](https://jlcpcb.com/help/article/different-design-in-your-pcb-files) · [Mouse-bite guide](https://jlcpcb.com/blog/mouse-bite-panelization-guide)

## Reproduce

```sh
bun install --frozen-lockfile
bun test ./experiments/panel

for stem in rev2-panel v-score-repro; do
  bun run build --pcb-png "experiments/panel/$stem.tsx"
  output="dist/experiments/panel/$stem"
  bun run tsci export "$output/circuit.json" -f gerbers -o "$PWD/$output/gerbers.zip"
done
```

The snapshot is the native PCB preview. The ZIPs are experimental outputs for inspection. The production `scripts/export-fabrication.ts` renders `index.circuit.tsx`, adjusts supplier orientation for the production eFuse, and deduplicates drills around `drill-L1-L4.drl`. The spike exports its two-layer Circuit JSON directly through the same `tsci export -f gerbers` path. The placeholder header pick-and-place rotations are unverified. [CLI Gerber export implementation](https://github.com/tscircuit/cli/blob/2bd5c5c/lib/shared/export-snippet.ts#L468)

![Three breakaway boards with native routed slots and mouse bites](panel.png)

## Native support and fabrication evidence

- `<panel>` accepts manually positioned `<board pcbX pcbY>` children and an auto-sized grid with `boardGap` and per-side padding. Padding reserves stock for rails. The spike uses manual positioning and a 118 × 78 mm panel around 45 × 60, 40 × 40, and 15 × 40 mm boards. It leaves at least 5.5 mm of stock outside the outer routed slots. The Circuit JSON has one `pcb_panel`, three positioned `pcb_board` records, and 24 rounded-rect `pcb_cutout` records referencing the panel. The board schema allows a `pcb_panel_id`, which is absent on the emitted boards in this spike. [Panel docs](https://docs.tscircuit.com/elements/panel) · [Panelization guide](https://docs.tscircuit.com/guides/tscircuit-essentials/panelization) · [Circuit JSON board schema](https://github.com/tscircuit/circuit-json/blob/23f6edc9834ec8b9d02a8a6b10f9398e7bedd187/src/pcb/pcb_board.ts#L20)
- `panelizationMethod="tab-routing"` generates cutouts that leave bridges and optionally perforates them. `tabCountPerEdge`, `<paneltab>`, and `<paneltabkeepout>` control placement on rectangular boards. `outline_routing` routes continuously around each board. In the automatic path the smallest board scales the slot width and bridge width for the whole panel. The drill diameter and pitch are derived from the slot width. [Tab controls](https://github.com/tscircuit/core/pull/5208) · [Automatic tab geometry](https://github.com/tscircuit/core/blob/b91191755805418e19d465732ee22e263d3226a4/lib/utils/panels/generate-panel-tabs-and-mouse-bites.ts)
- The ZIP has `drill_npth.drl` with `TF.FileFunction,NonPlated,1,2,NPTH`, 80 mouse bites on the 0.675 mm tool, and four 2 mm tooling holes from panel-level `<hole>` children. All 84 start as `pcb_hole` records. The six header drills are `pcb_plated_hole` records and go into `drill-L1-L2.drl` as PTH. [Excellon exporter](https://github.com/tscircuit/circuit-json-to-gerber/blob/ce5bacbb04b15bd7a653b9536be2410b6c85d00b/src/excellon-drill/convert-soup-to-excellon-drill-commands.ts#L134)
- The three panel-level `<fiducial>` children generate 1 mm copper flashes in `F_Cu.gbr`, each centered 3.85 mm from the panel edges. Their `pcb_smtpad` rows set `is_covered_with_solder_mask: true` and the corresponding openings are absent from `F_Mask.gbr`. Assembly needs exposed marks. [Fiducial docs](https://docs.tscircuit.com/elements/fiducial) · [Fiducial implementation](https://github.com/tscircuit/core/blob/b91191755805418e19d465732ee22e263d3226a4/lib/components/primitive-components/Fiducial.ts#L31) · [JLCPCB assembly dimensions](https://jlcpcb.com/capabilities/pcb-capabilities/)
- `Edge_Cuts.gbr` draws the panel perimeter and uses the cutouts for interior milling. The CLI emitted 25 closed contours, one for the perimeter and 24 for the cutouts, including intersecting loops at corners and in shared channels. The separate `circuit-json-to-gerber@0.0.129` package emitted nine contours from the same Circuit JSON after the upstream cutout-union fix. The repo lock uses `tscircuit@0.0.3321`, core `0.0.2514`, CLI `0.1.2499` and Circuit JSON `0.0.567`. A separate repeat with `tscircuit@0.0.3331`, core `0.0.2521` and CLI `0.1.2502` still emitted 25 contours. Both CLI exports identify their Gerber converter as `0.0.123` in the header. [Cutout-union fix](https://github.com/tscircuit/circuit-json-to-gerber/pull/318) · [Converter release](https://github.com/tscircuit/circuit-json-to-gerber/commit/ce5bacbb04b15bd7a653b9536be2410b6c85d00b) · [Core release](https://github.com/tscircuit/core/commit/b91191755805418e19d465732ee22e263d3226a4)
- `vScore` with `tab-routing` replaces mouse bites with drawing segments across individual tabs. It rejects simultaneous mouse bites and explicit tab controls. The zero-gap V-score repro emits eight `pcb_fabrication_note_path` records on `top` and their eight strokes in `F_Fab.gbr`. Two strokes trace the same 5 mm seam segment at x = 0, y = −2.5 to +2.5 mm on an 80 mm tall panel. `Edge_Cuts.gbr` has the routed contours and no score centerline. Circuit JSON has no dedicated score element. [Core V-score implementation](https://github.com/tscircuit/core/pull/5217) · [Circuit JSON PCB elements](https://github.com/tscircuit/circuit-json/blob/23f6edc9834ec8b9d02a8a6b10f9398e7bedd187/src/pcb/index.ts)

## JLCPCB geometry check

| Feature | JLCPCB guidance | Spike output |
| --- | --- | --- |
| Mouse-bite drill | 0.60 mm preferred, 0.5–0.8 mm general range, 5–8 holes per row | 0.675 mm NPTH and four holes per row |
| Perforation spacing | 0.35–0.40 mm web preferred with 0.30 mm minimum. At 0.60 mm diameter the preferred pitch is 0.95–1.00 mm. | 1.0125 mm pitch and 0.3375 mm web. Clears the minimum. |
| Breakaway tab | Use at least 5 mm bridge width per the depaneling guide. Keep the tabs distributed and clear of components. | Automatic shrink reduces the 5 mm request to 3.75 mm at the narrowest section. One centered bridge per edge with rows at both ends, including rail-side rows that JLCPCB says are unnecessary. |
| Routed gap | 1.6 or 2 mm typical, 1.2 mm minimum. Use 2 mm for rev-2. | Board edges are 2 mm apart. The sensor width shrinks each generated slot to 1.5 mm. At the shared channels the opposing slots overlap. |
| Copper keep-out | At least 0.2 mm from routed edges. At least 0.4 mm from V-score centerlines, with 1.0 mm preferred. Keep copper and vias away from perforations. | Placeholder component copper is at least 6.275 mm from its nominal board edge. Fiducial copper is 3.35 mm from the nearest outer panel edge. Repeat the check on the routed rev-2 layout. |
| V-score | Straight horizontal or vertical lines spanning the panel, zero gap at the seam, at least 70 × 70 mm panel, at least 2 mm between parallel scores. Use marked `V-CUT` lines on the dedicated outline layer with the routs and perimeter. | The 90 × 80 mm repro meets the panel size and zero gap, but it emits short, duplicated seam notes in a separate fabrication drawing layer. A remark can clarify intact delivery. The score geometry and label belong in the outline Gerber. |

[JLCPCB mouse-bite design guide](https://jlcpcb.com/blog/mouse-bite-panelization-guide) · [Depaneling dimensions](https://jlcpcb.com/blog/pcb-depaneling-guide) · [V-cut guide](https://jlcpcb.com/blog/v-cut-panelization-standards) · [Outline and order requirements](https://jlcpcb.com/help/article/instructions-for-ordering)

Mouse bites fit the unequal module outlines and support JLCPCB Economic Assembly. V-score would require reorganizing the panel around continuous cuts that miss every other module. Set the post-export mouse-bite geometry explicitly and confirm the 2 mm routed channels, tab placement, NPTH hits, exposed fiducials if needed, and intact delivery in JLCPCB's engineering files. [JLCPCB assembly options](https://jlcpcb.com/help/article/pcb-assembly-faqs) · [Production file review](https://jlcpcb.com/help/article/how-to-confirm-the-production-file)

## Upstream follow-up

- **tscircuit/core** · Use `rev2-panel.tsx` to request independent slot width, tab width, hole diameter, pitch and row controls so the 15 mm board can retain the specified fabrication geometry. The same TSX reproduces solder mask covering the rail fiducials.
- **tscircuit/core, circuit-json, circuit-json-to-gerber** · Use `v-score-repro.tsx` to request a first-class through-panel score path, a semantic Circuit JSON representation, and JLCPCB outline export. Existing `vScore` provides local tab scoring annotations. [Upstream V-score implementation](https://github.com/tscircuit/core/pull/5217)
- **tscircuit/cli** · Pick up the already-merged cutout union fix in the bundled exporter and verify the three-board TSX in CLI output. [Exporter repro](https://github.com/tscircuit/circuit-json-to-gerber/pull/317) · [Merged fix](https://github.com/tscircuit/circuit-json-to-gerber/pull/318)
