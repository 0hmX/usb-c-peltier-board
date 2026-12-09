import { resolve } from "node:path"

// Inspect the CLI's absolute metric Excellon output. Tool numbers can differ
// between files, so compare coordinates and actual drill diameters.
function drillHits(file: string, allowSlots: boolean): Set<string> {
  const lines = file.split(/\r?\n/)
  if (!lines.includes("METRIC") || !lines.includes("G90")) throw new Error("Expected absolute metric drill data")
  const diameters = new Map<string, number>()
  const hits = new Set<string>()
  let diameter: number | undefined
  for (const [index, line] of lines.entries()) {
    const tool = /^T(\d+)C([\d.]+)$/.exec(line)
    if (tool) diameters.set(tool[1]!, Number(tool[2]))
    const selection = /^T(\d+)$/.exec(line)
    if (selection) diameter = diameters.get(selection[1]!)
    if (line.startsWith("G85") && allowSlots) continue
    if (!/^[XY]|^G85/.test(line)) continue
    const point = /^X(-?[\d.]+)Y(-?[\d.]+)$/.exec(line)
    if (diameter === undefined || !point) throw new Error(`Unexpected drill operation ${line}`)
    if (allowSlots && lines[index + 1]?.startsWith("G85")) continue
    hits.add(`${diameter}/${Number(point[1])}/${Number(point[2])}`)
  }
  return hits
}

function run(command: string[]): string {
  const process = Bun.spawnSync(command, { stderr: "pipe" })
  if (process.exitCode !== 0) throw new Error(process.stderr.toString() || `${command[0]} failed`)
  return process.stdout.toString()
}

const [input = "index.circuit.tsx", filename = "fabrication.zip"] = Bun.argv.slice(2)
const archive = resolve(filename)
const exported = Bun.spawnSync(["./node_modules/.bin/tsci", "export", input, "-f", "gerbers", "-o", archive],
  { stdout: "inherit", stderr: "inherit" })
if (exported.exitCode !== 0) throw new Error("Gerber export failed")
const entries = run(["unzip", "-Z1", archive]).trim().split("\n")
const through = "drill-L1-L4.drl"
const partial = entries.filter(entry => /^drill-L\d+-L\d+\.drl$/.test(entry) && entry !== through)
if (partial.length) {
  const fullHits = drillHits(run(["unzip", "-p", archive, through]), true)
  for (const entry of partial) {
    const hits = drillHits(run(["unzip", "-p", archive, entry]), false)
    if (!hits.size || [...hits].some(hit => !fullHits.has(hit))) {
      throw new Error(`Review ${entry} in ${archive}; it contains drill data that cannot be deduplicated.`)
    }
  }
  run(["zip", "-d", archive, ...partial])
}
console.log(`Exported fabrication archive to ${archive}`)
