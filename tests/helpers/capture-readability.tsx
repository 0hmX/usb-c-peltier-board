import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { convertCircuitJsonToPcbSvg, convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { Circuit } from "tscircuit"
import { GeneralPdDriverBoard } from "../../src/board/general-pd"
import { boardFixture } from "./board-fixture"

const [view, output] = Bun.argv.slice(2)
if (!output || (view !== "pcb" && view !== "schematic")) {
  throw new Error("Usage: bun tests/helpers/capture-readability.tsx <pcb|schematic> <output directory>")
}
await mkdir(output, { recursive: true })

if (view === "pcb") {
  const circuit = await boardFixture()
  const json = circuit.getCircuitJson().filter(element =>
    element.type !== "pcb_trace" && element.type !== "pcb_copper_pour")
  for (const layer of ["top", "bottom"] as const) {
    await Bun.write(join(output, `pcb-${layer}.svg`), convertCircuitJsonToPcbSvg(json, {
      layer, width: 1200, height: 1154, includeVersion: false,
      showCourtyards: true, showSolderMask: true,
    }))
  }
} else {
  const circuit = new Circuit({ platform: { partsEngineDisabled: true } })
  circuit.add(<GeneralPdDriverBoard />)
  await circuit.renderUntilSettled()
  const json = circuit.getCircuitJson()
  for (const sheet of circuit.db.schematic_sheet.list()) {
    if (!["PD", "PD_PROTECTION", "TEC_BRIDGE", "FAN", "POWER", "LOGIC", "DEBUG"].includes(sheet.name)) continue
    await Bun.write(join(output, `${sheet.name.toLowerCase()}.svg`), convertCircuitJsonToSchematicSvg(json, {
      schematicSheetId: sheet.schematic_sheet_id, width: 1460, height: 1032, includeVersion: false,
    }))
  }
}
