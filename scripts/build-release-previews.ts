import type { AnyCircuitElement } from "circuit-json"
import { convertCircuitJsonTo3D, convertSceneToGLTF } from "circuit-json-to-gltf"
import { convertCircuitJsonToStackedSchematicSheetsSvg } from "circuit-to-svg"
import { join } from "node:path"
import { renderAssemblyPreview } from "./helpers/render-assembly-preview"

const output = Bun.argv[2] ?? "dist/index"
const circuit: AnyCircuitElement[] = await Bun.file(join(output, "circuit.json")).json()

await Bun.write(join(output, "schematic.svg"), convertCircuitJsonToStackedSchematicSheetsSvg(circuit, {
  width: 1200, height: 850, includeVersion: false,
}))

const scene = await convertCircuitJsonTo3D(circuit, { renderBoardTextures: true, textureResolution: 1024 })
const glb = await convertSceneToGLTF(scene, { binary: true, embedImages: true, forceIndices: true }) as ArrayBuffer
await Bun.write(join(output, "3d.png"), await renderAssemblyPreview(glb))
