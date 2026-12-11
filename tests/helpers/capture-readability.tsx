import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { boardFixture } from "./board-fixture"

const output = Bun.argv[2]
if (!output) throw new Error("Usage: bun tests/helpers/capture-readability.tsx <output directory>")
await mkdir(output, { recursive: true })

const circuit = await boardFixture()
const json = circuit.getCircuitJson().filter(element =>
  element.type !== "pcb_trace" && element.type !== "pcb_copper_pour")
const width = 1200
for (const layer of ["top", "bottom"] as const) {
  const svg = convertCircuitJsonToPcbSvg(json, {
    layer, width, height: 1154, includeVersion: false,
    showCourtyards: true, showSolderMask: true,
  })
  // Flip the complete view to read the bottom-side silkscreen from the back.
  const view = layer === "bottom"
    ? svg.replace(/^(<svg[^>]*>)/, `$1<g transform="translate(${width} 0) scale(-1 1)">`).replace(/<\/svg>$/, "</g></svg>")
    : svg
  await Bun.write(join(output, `pcb-${layer}.svg`), view)
}
