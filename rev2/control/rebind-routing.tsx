import { Circuit } from "tscircuit"
import { rename, rm } from "node:fs/promises"
import { assertStableSourceIds } from "../../scripts/helpers/assert-stable-source-ids"
import { enrichCopper } from "../../scripts/helpers/enrich-copper"
import { formatRoutedCopper } from "../../scripts/helpers/format-routed-copper"
import { renderSourceIds } from "../../scripts/helpers/render-source-ids"
import { assertCopperAssociations } from "../../tests/helpers/copper-associations"
import type { RoutedCopperProps } from "../../src/board/routed-copper"
import ControlModule from "./index"

const dataPath = new URL("./routing-data.json", import.meta.url)
const original = await Bun.file(dataPath).text()
const copper = JSON.parse(original) as RoutedCopperProps
const source = await renderSourceIds(ControlModule({ copper }))
const rebound = enrichCopper(source, copper)

const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
circuit.add(ControlModule({ copper: rebound }))
await circuit.renderUntilSettled()
assertStableSourceIds(source, circuit.getCircuitJson())
assertCopperAssociations(circuit.getCircuitJson(), rebound)

if (await Bun.file(dataPath).text() !== original) throw new Error("Control routing data changed during rebinding")
const temporary = new URL(`./routing-data.rebind-${process.pid}.tmp`, dataPath)
try {
  await Bun.write(temporary, formatRoutedCopper(rebound))
  await rename(temporary, dataPath)
} finally {
  await rm(temporary, { force: true })
}
console.log(`Rebound ${rebound.routes.length} Control trace paths. Run bun test tests/rev2-control-routing.test.tsx to check the copper.`)
