import type { AnyCircuitElement } from "circuit-json"
import { join } from "node:path"
import { assemblyReferenceSvg } from "./helpers/assembly-reference-svg"

const output = Bun.argv[2] ?? "dist/index"
const circuit: AnyCircuitElement[] = await Bun.file(join(output, "circuit.json")).json()
for (const side of ["top", "bottom"] as const) {
  await Bun.write(join(output, `assembly-${side}.svg`), assemblyReferenceSvg(circuit, side))
}
