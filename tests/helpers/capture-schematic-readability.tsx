import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { Circuit } from "tscircuit"
import { GeneralPdDriverBoard } from "../../src/board/general-pd"

const output = Bun.argv[2]
if (!output) throw new Error("Usage: bun tests/helpers/capture-schematic-readability.tsx <output directory>")
await mkdir(output, { recursive: true })

const circuit = new Circuit({ platform: { partsEngineDisabled: true } })
circuit.add(<GeneralPdDriverBoard />)
await circuit.renderUntilSettled()
const json = circuit.getCircuitJson()
for (const sheet of circuit.db.schematic_sheet.list()) {
  if (!sheet.name || !["PD", "PD_PROTECTION", "TEC_BRIDGE", "FAN", "POWER", "LOGIC", "DEBUG"].includes(sheet.name)) continue
  const svg = convertCircuitJsonToSchematicSvg(json, {
    schematicSheetId: sheet.schematic_sheet_id, width: 1460, height: 1032, includeVersion: false,
  })
  await Bun.write(join(output, `${sheet.name.toLowerCase()}.svg`), svg.replace(/[ \t]+$/gm, ""))
}
