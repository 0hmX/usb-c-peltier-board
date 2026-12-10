export function runCommand(command: string[]): string {
  const process = Bun.spawnSync(command, { stderr: "pipe" })
  if (process.exitCode !== 0) throw new Error(process.stderr.toString() || `${command[0]} failed`)
  return process.stdout.toString()
}
