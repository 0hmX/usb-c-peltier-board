import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runCommand } from "../../scripts/helpers/run-command"

export async function exportProductionGerbers() {
  const dir = await mkdtemp(join(tmpdir(), "peltier-gerbers-"))
  try {
    const archive = join(dir, "fab.zip")
    const exported = Bun.spawnSync(["bun", "run", "scripts/export-fabrication.ts", archive])
    if (exported.exitCode !== 0) throw new Error(exported.stderr.toString() || exported.stdout.toString())

    const entries = runCommand(["unzip", "-Z1", archive])
    const files = new Map(["drill-L1-L4.drl", "F_SilkScreen.gbr", "B_SilkScreen.gbr",
      "F_Cu.gbr", "B_Cu.gbr", "F_Mask.gbr", "B_Mask.gbr", "pick_and_place.csv"].map(name => [name, runCommand(["unzip", "-p", archive, name])]))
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
