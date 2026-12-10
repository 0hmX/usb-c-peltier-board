import { beforeAll, describe, expect, test } from "bun:test"
import type { Circuit } from "tscircuit"
import { boardFixture, placedComponents, FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { assemblyConnections } from "../src/assembly/models"
import { enclosureParts } from "../src/assembly/enclosure-models"
import provenance from "../assets/assembly/provenance.json"

import { assemblyFixture } from "./helpers/assembly-fixture"
import { externalGeometry } from "./helpers/external-geometry"
import { physicalSignature } from "./helpers/physical-signature"
import { electricalSignature } from "./helpers/electrical-signature"

let device: InstanceType<typeof Circuit>
let board: InstanceType<typeof Circuit>
const originalNames = ["TEC_DEFAULT", "USB_PD_CABLE", "USB_PROGRAM_CABLE", "TEC_POS_LEAD", "TEC_NEG_LEAD"]
const externalNames = ["INSULATING_MOUNT", ...originalNames, "HOT_PROBE", "COLD_PROBE", "HOT_PROBE_CABLE", "COLD_PROBE_CABLE", "FAN_DEFAULT", "FAN_CABLE", ...enclosureParts.map(part => part.name)]
const originalConnections = assemblyConnections.filter(connection => originalNames.includes(connection.partName))

beforeAll(async () => {
  board = await boardFixture()
}, FIXTURE_RENDER_TIMEOUT)

beforeAll(async () => {
  device = await assemblyFixture()
}, FIXTURE_RENDER_TIMEOUT)

describe("native Peltier assembly", () => {
  test("the default entry contains visible native models for the module, cables, temperature probes and fan", () => {
    expect(device.firstChild?.componentName).toBe("AssemblyDevice")
    expect(device.getCircuitJson().filter(item => item.type.endsWith("_error"))).toEqual([])
    const external = device.db.source_component.list().filter(part => part.ftype === "subassembly")
    expect(external.map(part => part.name).sort()).toEqual([...externalNames].sort())
    for (const part of external) {
      expect(part.supplier_part_numbers?.jlcpcb).toBeUndefined()
      expect(device.db.pcb_component.list().filter(pcb => pcb.source_component_id === part.source_component_id)).toHaveLength(0)
      expect(device.db.source_port.list().filter(port => port.source_component_id === part.source_component_id)).toHaveLength(0)
      const cad = device.db.cad_component.list().find(model => model.source_component_id === part.source_component_id)!
      expect(cad).toBeDefined()
      expect(cad.pcb_component_id).toBeUndefined()
      expect(cad.model_jscad).toBeDefined()
      const { mesh } = externalGeometry(device, part.name)
      expect(mesh.triangles.length).toBeGreaterThan(0)
      expect(mesh.triangles.every(triangle => triangle.vertices.every(vertex =>
        Number.isFinite(vertex.x) && Number.isFinite(vertex.y) && Number.isFinite(vertex.z)))).toBe(true)
      for (const axis of ["x", "y", "z"] as const)
        expect(mesh.boundingBox.max[axis] - mesh.boundingBox.min[axis]).toBeGreaterThan(0)
    }
  }, FIXTURE_RENDER_TIMEOUT)

  test("the mechanical assembly preserves the entire physical PCB and its electrical connections", () => {
    expect(device.db.pcb_board.list()).toHaveLength(1)
    expect(placedComponents(device).filter(part => !part.do_not_place)).toHaveLength(
      placedComponents(board).filter(part => !part.do_not_place).length)
    expect(placedComponents(device).filter(part => !part.do_not_place)).toHaveLength(203)
    expect(placedComponents(device).filter(part => part.do_not_place)).toHaveLength(9)
    expect(physicalSignature(device)).toEqual(physicalSignature(board))
    expect(electricalSignature(device)).toEqual(electricalSignature(board))
  })

  test("accessory solids meet the real connector endpoints with correct TEC polarity and documented dimensions", () => {
    expect(originalConnections.map(connection => [connection.partName, connection.boardConnector,
      "pin" in connection ? connection.pin : undefined])).toEqual([
      ["USB_PD_CABLE", "J_USB", undefined], ["USB_PROGRAM_CABLE", "J_PROGRAM", undefined],
      ["TEC_POS_LEAD", "J_TEC", "pin1"], ["TEC_NEG_LEAD", "J_TEC", "pin2"],
    ])
    const { source: tecSource, cad: tecCad, mesh: tecMesh } = externalGeometry(device, "TEC_DEFAULT")
    expect(tecSource.display_name).toContain("TEC1-12706")
    // loadJscadPlan converts circuit XY/Z into scene XZ/Y. Dimensions must
    // match the selected product's recorded envelope, not just its CAD label.
    const spans = (["x", "z", "y"] as const).map(axis => tecMesh.boundingBox.max[axis] - tecMesh.boundingBox.min[axis])
    for (let i = 0; i < 3; i++) expect(spans[i]!).toBeCloseTo(provenance.peltier.bodyDimensionsMm[i]!, 5)
    expect(provenance.peltier.source).toBe("https://www.amazon.com/dp/B00M1PM7H6")
    expect(provenance.peltier.nativePart).toBe(tecSource.name)
    expect(provenance.peltier.leadParts.map(lead => [lead.nativePart, lead.boardConnector, lead.pin])).toEqual(
      originalConnections.flatMap(connection => "pin" in connection
        ? [[connection.partName, connection.boardConnector, connection.pin]] : []))
    expect(provenance.usbCables.quantity).toBe(2)
    expect(provenance.usbCables.roles.map(role => role.boardPort).sort()).toEqual(["J_PROGRAM", "J_USB"])
    expect(provenance.usbCables.roles.map(role => [role.nativePart, role.boardPort])).toEqual(
      originalConnections.filter(connection => !("pin" in connection)).map(connection => [connection.partName, connection.boardConnector]))
    // Verify the rendered lead colors agree with their electrical polarity.
    for (const [name, positive] of [["TEC_POS_LEAD", true], ["TEC_NEG_LEAD", false]] as const) {
      const triangles = externalGeometry(device, name).mesh.triangles
      expect(triangles.every(triangle => {
        const color = triangle.material?.color
        return Array.isArray(color) && (positive
          ? color[0] > color[1] + 0.3 && color[0] > color[2] + 0.3
          : Math.max(...color) < 0.25)
      })).toBe(true)
    }

    for (const connection of originalConnections) {
      const part = device.db.source_component.list().find(part => part.name === connection.boardConnector)!
      const pcb = device.db.pcb_component.list().find(pcb => pcb.source_component_id === part.source_component_id)!
      if ("pin" in connection) {
        const pin = Number(connection.pin.slice(3))
        const sourcePort = device.db.source_port.list().find(port => port.source_component_id === part.source_component_id && port.pin_number === pin)!
        const pcbPort = device.db.pcb_port.list().find(port => port.source_port_id === sourcePort.source_port_id)!
        expect(connection.boardPoint[0]).toBeCloseTo(pcbPort.x, 5)
        expect(connection.boardPoint[1]).toBeCloseTo(pcbPort.y, 5)
        const trace = device.db.source_trace.list().find(trace => trace.connected_source_port_ids.includes(sourcePort.source_port_id))!
        const net = device.db.source_net.list().find(net => trace.connected_source_net_ids.includes(net.source_net_id))!
        expect(net.name).toBe(pin === 1 ? "TEC_POS" : "GND")
        const point = connection.modulePoint
        expect(point[0]).toBeCloseTo(tecCad.position.x + tecMesh.boundingBox.min.x, 5)
        expect(point[1]).toBeGreaterThan(tecCad.position.y + tecMesh.boundingBox.min.z)
        expect(point[1]).toBeLessThan(tecCad.position.y + tecMesh.boundingBox.max.z)
      } else {
        // tscircuit infers this metadata from silk outlines. With intentionally
        // no silk, keep the established physical USB face/anchor contract, not
        // the now outline-free inference (which points at the wrong edge).
        expect(pcb.rotation).toBe(270)
        expect(connection.boardPoint[0]).toBeCloseTo(parseFloat(String(pcb.display_offset_x)) - 7.237483112, 5)
        expect(connection.boardPoint[1]).toBeCloseTo(parseFloat(String(pcb.display_offset_y)), 5)
        expect(externalGeometry(device, connection.partName).source.display_name).toContain("Cable Matters 201440")
      }
      const { cad, mesh } = externalGeometry(device, connection.partName)
      expect(cad.rotation).toEqual({ x: 0, y: 0, z: 0 })
      const offset = { x: cad.position.x, y: cad.position.z, z: cad.position.y }
      // Check actual triangulated solids enclose both their board attachment
      // and authored wire path; this catches an offset applied twice or lost.
      for (const [x, circuitY, height] of [connection.boardPoint, ...connection.path]) {
        const point = { x, y: height, z: circuitY }
        for (const axis of ["x", "y", "z"] as const) {
          expect(point[axis]).toBeGreaterThanOrEqual(mesh.boundingBox.min[axis] + offset[axis] - 0.01)
          expect(point[axis]).toBeLessThanOrEqual(mesh.boundingBox.max[axis] + offset[axis] + 0.01)
        }
      }
    }
  })
})
