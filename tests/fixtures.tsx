import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ReactElement } from "react"
import { Circuit } from "tscircuit"
import { GeneralPdDriverBoard } from "../src/board/general-pd"

// Full four-layer pours and native DRC can take several minutes on a busy host.
export const FIXTURE_RENDER_TIMEOUT = 300_000

// Native manually placed vias have PCB component proxies but no purchased or
// schematic source component. Reject other missing owners rather than hiding them.
export function placedComponents(circuit: InstanceType<typeof Circuit>) {
  const sources = new Set(circuit.db.source_component.list().map(part => part.source_component_id))
  const ports = new Map(circuit.db.pcb_port.list().map(port => [port.pcb_port_id, port]))
  const sourcePorts = new Map(circuit.db.source_port.list().map(port => [port.source_port_id, port]))
  const viaOwners = new Set(circuit.db.pcb_via.list().flatMap(via => via.pcb_port_ids ?? [])
    .map(id => sourcePorts.get(ports.get(id)?.source_port_id ?? "")?.source_component_id)
    .filter((id): id is string => !!id))
  return circuit.db.pcb_component.list().filter(part => {
    if (sources.has(part.source_component_id)) return true
    if (!viaOwners.has(part.source_component_id)) throw new Error(`PCB component has no source or via owner: ${part.pcb_component_id}`)
    return false
  })
}

// Tests use the committed supplier footprints/pin maps and run local DRC.
// Live catalog enrichment belongs to the build and stock audit, not fixtures.
export async function renderFixture(element: ReactElement) {
  const circuit = new Circuit({ platform: { schematicDisabled: true, partsEngineDisabled: true } })
  circuit.add(element)
  await circuit.renderUntilSettled()
  return circuit
}

let board: ReturnType<typeof renderFixture> | undefined
export const boardFixture = () => board ??= renderFixture(<GeneralPdDriverBoard schematicDisabled />)

async function exportProductionGerbers() {
  const dir = await mkdtemp(join(tmpdir(), "peltier-gerbers-"))
  try {
    const archive = join(dir, "fab.zip")
    const exported = Bun.spawnSync(["bun", "run", "scripts/export-fabrication.ts", archive])
    if (exported.exitCode !== 0) throw new Error(exported.stderr.toString() || exported.stdout.toString())

    function unzip(...args: string[]) {
      const result = Bun.spawnSync(["unzip", ...args])
      if (result.exitCode !== 0) throw new Error(result.stderr.toString())
      return result.stdout.toString()
    }
    const entries = unzip("-Z1", archive)
    const files = new Map(["drill-L1-L4.drl", "F_SilkScreen.gbr", "B_SilkScreen.gbr",
      "F_Cu.gbr", "B_Cu.gbr", "F_Mask.gbr", "B_Mask.gbr", "pick_and_place.csv"].map(name => [name, unzip("-p", archive, name)]))
    return {
      entries,
      log: exported.stdout.toString() + exported.stderr.toString(),
      read(name: string) {
        const file = files.get(name)
        if (file === undefined) throw new Error(`Unknown fabrication entry: ${name}`)
        return file
      },
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// Copper, placement and legend assertions inspect the same live production export.
let productionGerbers: ReturnType<typeof exportProductionGerbers> | undefined
export const productionGerberFixture = () => productionGerbers ??= exportProductionGerbers()
