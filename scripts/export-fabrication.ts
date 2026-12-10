import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createElement } from "react"
import { Circuit } from "tscircuit"
import { getPlatformConfig } from "@tscircuit/eval"
import Assembly from "../index.circuit"

// Compare round drill hits by physical diameter and coordinates. Preserve the
// two-line G85 slot operations and all tool definitions.
function readDrill(file: string, allowSlots: boolean) {
  const lines = file.split(/\r?\n/)
  if (!lines.includes("METRIC") || !lines.includes("G90")) throw new Error("Expected absolute metric drill data")
  const diameters = new Map<string, number>()
  const hits = new Set<string>()
  let diameter: number | undefined
  const unique = lines.filter((line, index) => {
    const tool = /^T(\d+)C([\d.]+)$/.exec(line)
    if (tool) diameters.set(tool[1]!, Number(tool[2]))
    const selection = /^T(\d+)$/.exec(line)
    if (selection) diameter = diameters.get(selection[1]!)
    if (allowSlots && (line.startsWith("G85") || lines[index + 1]?.startsWith("G85"))) return true
    if (!/^[XY]|^G85/.test(line)) return true
    const point = /^X(-?[\d.]+)Y(-?[\d.]+)$/.exec(line)
    if (diameter === undefined || !point) throw new Error(`Unexpected drill operation ${line}`)
    const hit = `${diameter}/${Number(point[1])}/${Number(point[2])}`
    if (hits.has(hit)) return false
    hits.add(hit)
    return true
  })
  return { hits, file: unique.length === lines.length ? file : unique.join("\n") }
}

function run(command: string[]): string {
  const process = Bun.spawnSync(command, { stderr: "pipe" })
  if (process.exitCode !== 0) throw new Error(process.stderr.toString() || `${command[0]} failed`)
  return process.stdout.toString()
}

if (Bun.argv.length > 3 || Bun.argv[2]?.endsWith(".json")) {
  throw new Error("Usage: bun run fabrication:export [output.zip]. Production always renders index.circuit.tsx with supplier orientation data.")
}
const archive = resolve(Bun.argv[2] ?? "fabrication.zip")
// Reuse the CLI's project cache for supplier footprints and orientation lookups.
const cacheDir = resolve(".tscircuit/cache")
mkdirSync(cacheDir, { recursive: true })
function cacheFile(key: string) {
  const prefix = key.replace(/[^a-zA-Z0-9]/g, "_").slice(-10)
  return join(cacheDir, `${prefix}-${createHash("md5").update(key).digest("hex")}.json`)
}
const circuit = new Circuit({
  platform: getPlatformConfig({
    enablePartOrientationAnalysis: true,
    schematicDisabled: true,
    localCacheEngine: {
      getItem(key) {
        try { return readFileSync(cacheFile(key), "utf8") } catch { return null }
      },
      setItem(key, value) {
        writeFileSync(cacheFile(key), value)
      },
    },
  }),
})
circuit.add(createElement(Assembly))
await circuit.renderUntilSettled()
const programEfuse = circuit.db.source_component.list().find(part => part.name === "U_PROGRAM_OVP")
const placement = circuit.db.pcb_component.list().find(part => part.source_component_id === programEfuse?.source_component_id)
if (!placement || programEfuse?.supplier_part_numbers?.jlcpcb?.[0] !== "C3662807") {
  throw new Error("Review PROGRAM eFuse placement against its supplier footprint")
}
// C3662807 uses the same upper-left pin-1 polygon as the authored land pattern.
// The supplier analysis does not infer pin 1 from that polygon.
circuit.db.pcb_component.update(placement.pcb_component_id, {
  supplier_pin1_location_map: { jlcpcb: "leftside_top", ...placement.supplier_pin1_location_map },
})
const staging = mkdtempSync(join(tmpdir(), "peltier-fabrication-"))
try {
  const source = join(staging, "assembly.circuit.json")
  writeFileSync(source, JSON.stringify(circuit.getCircuitJson()))
  const exported = Bun.spawnSync(["./node_modules/.bin/tsci", "export", source, "-f", "gerbers", "-o", archive],
    { stdout: "inherit", stderr: "inherit" })
  if (exported.exitCode !== 0) throw new Error("Gerber export failed")
} finally {
  rmSync(staging, { recursive: true, force: true })
}
const entries = run(["unzip", "-Z1", archive]).trim().split("\n")
const through = "drill-L1-L4.drl"
const original = run(["unzip", "-p", archive, through])
const full = readDrill(original, true)
const partial = entries.filter(entry => /^drill-L\d+-L\d+\.drl$/.test(entry) && entry !== through)
for (const entry of partial) {
  const { hits } = readDrill(run(["unzip", "-p", archive, entry]), false)
  if (!hits.size || [...hits].some(hit => !full.hits.has(hit))) {
    throw new Error(`Review ${entry} in ${archive}; it contains drill data that cannot be deduplicated.`)
  }
}
if (partial.length) run(["zip", "-d", archive, ...partial])
if (full.file !== original) {
  const dir = mkdtempSync(join(tmpdir(), "peltier-drill-"))
  try {
    const target = join(dir, through)
    writeFileSync(target, full.file)
    run(["zip", "-j", archive, target])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
console.log(`Exported fabrication archive to ${archive}`)
