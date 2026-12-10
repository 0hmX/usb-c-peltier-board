import { mkdir, readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { convertCircuitJsonTo3D, convertSceneToGLTF } from "circuit-json-to-gltf"

import { describeAssembly } from "./helpers/describe-assembly"
import { renderAssemblyPreview } from "./helpers/render-assembly-preview"
const output = resolve(process.argv[2] ?? "dist/assembly")
await mkdir(output, { recursive: true })
const circuitSource = await readFile("dist/index/circuit.json", "utf8")
const template = JSON.parse(await readFile("assets/assembly/provenance.json", "utf8"))
const { renderCircuit, provenance } = describeAssembly(circuitSource, template)
const scene = await convertCircuitJsonTo3D(renderCircuit, { renderBoardTextures: true, textureResolution: 2048 })

const glb = await convertSceneToGLTF(scene, { binary: true, embedImages: true, forceIndices: true }) as ArrayBuffer
await writeFile(resolve(output, "assembly.glb"), new Uint8Array(glb))
await writeFile(resolve(output, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n")
const png = await renderAssemblyPreview(glb)
await writeFile(resolve(output, "assembly.png"), png)
const viewerSource = await Bun.build({ entrypoints: ["scripts/assembly-viewer.js"], target: "browser", minify: true })
if (!viewerSource.success) throw new Error("Could not bundle assembly viewer")
const js = await viewerSource.outputs[0].text()
const html = await readFile("assets/assembly/viewer.html", "utf8")
await writeFile(resolve(output, "assembly.html"), html.replace("__GLB__", Buffer.from(glb).toString("base64")).replace("__PREVIEW__", Buffer.from(png).toString("base64")).replace("__VIEWER__", () => js))
console.log(`Assembly exported to ${output}`)
