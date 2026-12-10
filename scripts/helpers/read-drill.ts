type DrillTool = string

// Compare round drill hits by physical diameter and coordinates. Preserve the
// two-line G85 slot operations and all tool definitions.
export function readDrill(file: string, allowSlots: boolean) {
  const lines = file.split(/\r?\n/)
  if (!lines.includes("METRIC") || !lines.includes("G90")) throw new Error("Expected absolute metric drill data")
  const diameters = new Map<DrillTool, number>()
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
