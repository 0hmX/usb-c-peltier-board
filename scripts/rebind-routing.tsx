import { Circuit } from "tscircuit"
import { mkdir, rename, rm } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { GeneralPdDriverBoard } from "../src/board/general-pd"
import type { RoutedCopperProps } from "../src/board/routed-copper"
import { assertCopperAssociations } from "../tests/helpers/copper-associations"
import { assertStableSourceIds } from "./helpers/assert-stable-source-ids"
import { enrichCopper } from "./helpers/enrich-copper"
import { formatRoutedCopper } from "./helpers/format-routed-copper"
import { unwrapSavedCopper, wrapSavedCopper } from "./helpers/saved-copper-module"
import { renderSourceIds } from "./helpers/render-source-ids"
import { withCopper } from "./helpers/with-copper"

const path = new URL("../src/board/saved-copper.ts", import.meta.url)
const outputPath = process.argv[2] ? resolve(process.argv[2]) : undefined
if (outputPath === fileURLToPath(path)) throw new Error("Circuit output must not overwrite saved-copper.ts")
const capturedText = await Bun.file(path).text()
const copper = JSON.parse(unwrapSavedCopper(capturedText)) as RoutedCopperProps
const board = GeneralPdDriverBoard({ schematicDisabled: true })

// Both phases use one captured component graph and one captured copper dataset.
const source = await renderSourceIds(withCopper(board, copper))
console.log("Source snapshot complete; rendering rebound copper and pours")
const enriched = enrichCopper(source, copper)
const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
circuit.add(withCopper(board, enriched))
await circuit.renderUntilSettled()
const rendered = circuit.getCircuitJson()
assertStableSourceIds(source, rendered)
assertCopperAssociations(rendered, enriched)
if (await Bun.file(path).text() !== capturedText) throw new Error("saved-copper.ts changed during rendering; rerun against the latest data")
const temporary = new URL(`./saved-copper.rebind-${process.pid}.tmp`, path)
try {
  await Bun.write(temporary, wrapSavedCopper(formatRoutedCopper(enriched)))
  await rename(temporary, path)
} finally {
  await rm(temporary, { force: true })
}
if (outputPath) {
  await mkdir(dirname(outputPath), { recursive: true })
  await Bun.write(outputPath, JSON.stringify(rendered, null, 2) + "\n")
}
const errors: Record<string, number> = {}
for (const item of rendered.filter(item => item.type.includes("error"))) errors[item.type] = (errors[item.type] ?? 0) + 1
console.log(JSON.stringify({ reboundRoutes: enriched.routes.length, nativeErrors: errors, circuitPath: outputPath }))
console.log("Saved source associations. Run bun test tests/routing.test.tsx to validate the physical board.")
