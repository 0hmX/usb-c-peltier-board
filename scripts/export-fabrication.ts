import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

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
const exported = Bun.spawnSync(["./node_modules/.bin/tsci", "export", "index.circuit.tsx", "-f", "gerbers", "-o", archive],
  { stdout: "inherit", stderr: "inherit" })
if (exported.exitCode !== 0) throw new Error("Gerber export failed")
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
