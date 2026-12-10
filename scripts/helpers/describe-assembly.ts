import { createHash } from "node:crypto"
import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type provenanceTemplate from "../../assets/assembly/provenance.json"
import { enclosureParts } from "../../src/assembly/enclosure-models"
import { assemblyConnections } from "../../src/assembly/models"

export function describeAssembly(circuitSource: string, provenance: typeof provenanceTemplate) {
  const circuit = JSON.parse(circuitSource) as AnyCircuitElement[]
  const db = cju(circuit)
  const board = db.pcb_board.list()[0]
  if (!board) throw new Error("Build the PCB first: bun run build")
  const dnpPads = db.pcb_component.list().filter(e => e.do_not_place)
  const dnpPcbIds = new Set(dnpPads.map(e => e.pcb_component_id)), dnpSourceIds = new Set(dnpPads.map(e => e.source_component_id))
  const sourceParts = db.source_component.list()
  const cadParts = db.cad_component.list()
  const sourcePartIds = new Set(sourceParts.map(part => part.source_component_id))
  const purchasedIds = new Set(db.pcb_component.list().filter(e =>
    !e.do_not_place && sourcePartIds.has(e.source_component_id))
    .map(e => e.source_component_id))
  const copperTestPads = dnpPads.map(e => ({ reference: db.source_component.get(e.source_component_id)?.name, center: e.center, geometry: "Actual exposed PCB copper; no component body" }))
  const components = sourceParts.filter(e => purchasedIds.has(e.source_component_id)).map(e => {
    const cad = cadParts.find(c => c.source_component_id === e.source_component_id)
    return { reference: e.name, manufacturerPartNumber: e.manufacturer_part_number, jlcpcb: e.supplier_part_numbers?.jlcpcb, geometry: cad?.model_obj_url ?? cad?.model_glb_url ?? cad?.model_stl_url ?? (cad?.model_jscad ? "Component-wrapper JSCAD geometry; see source for dimensional provenance" : "Generic component envelope"), stepReference: cad?.model_step_url }
  })
  const nativeAssembly = {
    ...provenance.nativeAssembly,
    source: "src/assembly/general-pd-assembly.tsx",
    api: "https://docs.tscircuit.com/elements/assembly-part",
    geometry: "Native assembly.device with CAD-only enclosure, thermal stack, peripherals and cable paths. The fan uses manufacturer NF-A8 family CAD. The enclosure and thermal geometry are prototype envelopes documented in docs/enclosure.md.",
    components: sourceParts.filter(e => e.ftype === "subassembly").map(e => {
      const cad = cadParts.find(c => c.source_component_id === e.source_component_id)
      if (!cad?.model_jscad || cad.pcb_component_id) throw new Error(`Missing native accessory geometry: ${e.name}`)
      return { reference: e.name, description: e.display_name, positionMm: cad.position, geometry: "Native JSCAD; see peripheral dimensional provenance" }
    }),
    connections: assemblyConnections.map(({ partName, boardConnector, boardPoint, path, ...part }) => ({
      reference: partName, boardConnector, pin: "pin" in part ? part.pin : undefined, boardPointMm: boardPoint, pathMm: path,
      conductors: "conductors" in part ? part.conductors : undefined,
      probePointMm: "probePoint" in part ? part.probePoint : undefined,
      fanPointMm: "fanPoint" in part ? part.fanPoint : undefined,
      locatorPointMm: "locatorPoint" in part ? part.locatorPoint : undefined,
    })),
    mapping: "Connector attachment points derive from shared connector placements and exact supplier-footprint XY insertion/pin offsets. Fan contacts/locator match the actual Molex47053-1000 footprint. USB Z=2.5 mm, TEC Z=12 mm, probe Z=9 mm and fan mating Z=6.8 mm are illustrative; cable bends, plug envelopes and fan exit location are not fit-qualified.",
  }
  if (!purchasedIds.size || components.length !== purchasedIds.size || copperTestPads.some(pad => !pad.reference) || nativeAssembly.components.length !== 12 + enclosureParts.length)
    throw new Error("Expected a complete PCB source inventory and all native accessories")
  for (const reference of ["TP_BOOTSEL", "TP_SWCLK", "TP_RUN", "TP_SWDIO", "TP_GND", "TP_3V3", "TP_5V", "TP_SCL", "TP_SDA"])
    if (!copperTestPads.some(pad => pad.reference === reference)) throw new Error(`Missing required copper feature ${reference}`)
  for (const part of components)
    if (!part.jlcpcb?.some((code: string) => /^C\d+$/.test(code))) throw new Error(`Missing JLCPCB code for ${part.reference}`)
  // DNP copper test pads remain in the PCB texture, with no artificial component bodies.
  const excludedCad = new Set<AnyCircuitElement>(cadParts.filter(cad =>
    (cad.pcb_component_id !== undefined && dnpPcbIds.has(cad.pcb_component_id)) || dnpSourceIds.has(cad.source_component_id)))
  const renderCircuit = circuit.filter(element => !excludedCad.has(element))
  return {
    renderCircuit,
    provenance: {
      ...provenance,
      pcb: {
        ...provenance.pcb,
        circuitSha256: createHash("sha256").update(circuitSource).digest("hex"),
        dimensionsMm: [board.width, board.height, board.thickness],
        centerMm: board.center,
        copperTestPads,
        components,
      },
      nativeAssembly,
    },
  }
}
