import { beforeAll, describe, expect, test } from "bun:test"
import type { Circuit } from "tscircuit"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { assemblyConnections, hotProbe, coldProbe, hotProbeCable, coldProbeCable, fan, fanCable } from "../src/assembly/models"
import { moduleCenter } from "../src/assembly/enclosure-models"
import provenance from "../assets/assembly/provenance.json"

import { assemblyFixture } from "./helpers/assembly-fixture"
import { externalGeometry } from "./helpers/external-geometry"
import { electricalSignature } from "./helpers/electrical-signature"
import { nearPoint } from "./helpers/near-point"

let device: InstanceType<typeof Circuit>
beforeAll(async () => {
  device = await assemblyFixture()
}, FIXTURE_RENDER_TIMEOUT)

describe("native Peltier assembly", () => {
  test("both factory probe cables render three correctly colored conductors at the actual sensor terminals", () => {
    const details = provenance.temperatureProbes
    expect(details.source).toBe("https://www.amazon.com/dp/B00M1PM55K")
    expect(details.quantityUsed).toBe(2)
    expect(details.cableLengthMm).toBe(1_000)
    expect(details.housingDimensionsVerified).toBe(false)
    expect(details.roles.map(role => [role.role, role.boardPort, role.nativePart, role.cableNativePart, role.gpio])).toEqual([
      ["HOT", "J_HOT_SENSOR", "HOT_PROBE", "HOT_PROBE_CABLE", "GP8"],
      ["COLD", "J_COLD_SENSOR", "COLD_PROBE", "COLD_PROBE_CABLE", "GP9"],
    ])
    expect(assemblyConnections.filter(connection => "probePoint" in connection).map(connection =>
      [connection.partName, connection.boardConnector])).toEqual([
      ["HOT_PROBE_CABLE", "J_HOT_SENSOR"], ["COLD_PROBE_CABLE", "J_COLD_SENSOR"],
    ])
    const pins = new Map(electricalSignature(device).map(json => {
      const pin = JSON.parse(json) as { name: string; pin: number; nets: string[] }
      return [`${pin.name}.${pin.pin}`, pin.nets] as const
    }))
    for (const [probe, cable, side] of [[hotProbe, hotProbeCable, "HOT"], [coldProbe, coldProbeCable, "COLD"]] as const) {
      const { source: probeSource, cad: probeCad, mesh: probeMesh } = externalGeometry(device, probe.partName)
      expect(probeSource.display_name).toContain("HiLetgo DS18B20")
      expect(probeSource.display_name).toContain("illustrative")
      expect(probeCad.position).toEqual({ x: probe.position[0], y: probe.position[1], z: probe.position[2] })
      expect(probeMesh.boundingBox.max.x - probeMesh.boundingBox.min.x).toBeCloseTo(details.illustrativeHousingEnvelopeMm.length, 5)
      for (const axis of ["y", "z"] as const)
        expect(probeMesh.boundingBox.max[axis] - probeMesh.boundingBox.min[axis]).toBeCloseTo(details.illustrativeHousingEnvelopeMm.diameter, 5)
      // The jacket joins the rear center of the actual rendered cylinder.
      expect(cable.probePoint).toEqual(probe.cableEndPoint)
      expect(cable.probePoint[0]).toBeCloseTo(probeCad.position.x + probeMesh.boundingBox.min.x, 5)
      expect(cable.probePoint[1]).toBe(probeCad.position.y)
      expect(cable.probePoint[2]).toBe(probeCad.position.z)
      expect(cable.path[cable.path.length - 1]).toEqual(cable.probePoint)
      expect(cable.conductors.map(conductor => [conductor.pin, conductor.signal, conductor.colorName])).toEqual([
        ["pin1", `${side}_PROBE_3V3`, "red"], ["pin2", `${side}_SENSOR_DATA`, "yellow"], ["pin3", "GND", "black"],
      ])
      const { cad, mesh } = externalGeometry(device, cable.partName)
      expect(cad.rotation).toEqual({ x: 0, y: 0, z: 0 })
      const connector = device.db.source_component.list().find(part => part.name === cable.boardConnector)!
      for (const conductor of cable.conductors) {
        const pin = Number(conductor.pin.slice(3))
        const sourcePort = device.db.source_port.list().find(port =>
          port.source_component_id === connector.source_component_id && port.pin_number === pin)!
        const physicalPort = device.db.pcb_port.list().find(port => port.source_port_id === sourcePort.source_port_id)!
        expect(conductor.boardPoint[0]).toBeCloseTo(physicalPort.x, 5)
        expect(conductor.boardPoint[1]).toBeCloseTo(physicalPort.y, 5)
        expect(pins.get(`${cable.boardConnector}.${pin}`)).toEqual([conductor.signal])
        expect(conductor.path[0]).toEqual(conductor.boardPoint)
        expect(conductor.path[conductor.path.length - 1]).toEqual(cable.path[0])
        for (let i = 1; i < conductor.path.length; i++)
          expect(conductor.path[i]![0]).toBeGreaterThanOrEqual(conductor.path[i - 1]![0])
        const [r, g, b] = conductor.color
        expect(conductor.colorName === "red" ? r > g + 0.3 && r > b + 0.3 :
          conductor.colorName === "yellow" ? r > 0.6 && g > 0.5 && b < 0.2 : Math.max(r, g, b) < 0.2).toBe(true)
        const coloredVertices = mesh.triangles.filter(triangle => {
          const color = triangle.material?.color
          return Array.isArray(color) && conductor.color.every((value, i) => Math.abs(color[i]! - value) < 1e-6)
        }).flatMap(triangle => triangle.vertices)
        expect(coloredVertices.length).toBeGreaterThan(0)
        // Matching-color polygons must physically reach every wire endpoint;
        // a colored metadata label or a broad overall bounding box is insufficient.
        for (const point of conductor.path) expect(nearPoint(coloredVertices, { point, radius: 0.36, origin: cad.position })).toBe(true)
      }
      const blackVertices = mesh.triangles.filter(triangle => {
        const color = triangle.material?.color
        return Array.isArray(color) && Math.max(...color.slice(0, 3)) < 0.2
      }).flatMap(triangle => triangle.vertices)
      for (const point of cable.path) expect(nearPoint(blackVertices, { point, radius: 1.51, origin: cad.position })).toBe(true)
    }
  })

  test("manufacturer fan CAD and the four-wire factory plug match the board pinout", () => {
    const details = provenance.fan
    expect(details.source).toBe("https://www.amazon.com/dp/B00NEMG62M")
    expect(details.dimensionsVerified).toBe(true)
    expect(details.nativePart).toBe(fan.partName)
    expect(details.cableNativePart).toBe(fanCable.partName)
    expect(details.boardConnector).toBe(fanCable.boardConnector)
    expect(details.nominalVoltageV).toBe(12)
    expect(details.maximumInputCurrentA).toBeLessThan(details.boardContinuousFanBudgetA)
    expect(details.cableLengthMm).toBe(fanCable.cableLengthMm)
    expect(details.extensionFitted).toBe(false)
    expect(details.lowNoiseAdaptorFitted).toBe(false)
    const { source, cad, mesh } = externalGeometry(device, fan.partName)
    expect(source.display_name).toContain("official NF-A8 family CAD")
    expect(fan.model.polygons.length).toBe(details.geometry.conversion.triangles)
    // The rounded source mesh has 33 degenerate faces that the renderer omits.
    expect(mesh.triangles.length).toBe(details.geometry.conversion.renderedTriangles)
    expect(cad.position).toEqual({ x: fan.position[0], y: fan.position[1], z: fan.position[2] })
    for (const [i, axis] of (["x", "z", "y"] as const).entries())
      expect(mesh.boundingBox.max[axis] - mesh.boundingBox.min[axis]).toBeCloseTo(details.bodyWithPadsDimensionsMm[i]!, 4)
    expect(fan.mountingHoleSpacingMm).toBe(details.mountingHoleSpacingMm)
    // The fan aligns with the thermal stack and clears both the PCB and TEC.
    const pcb = device.db.pcb_board.list()[0]!
    expect(cad.position.x + mesh.boundingBox.min.x).toBeGreaterThan(pcb.center.x + pcb.width! / 2)
    const tec = externalGeometry(device, "TEC_DEFAULT")
    expect(cad.position.x).toBe(moduleCenter[0])
    expect(cad.position.y).toBe(moduleCenter[1])
    expect(cad.position.z + mesh.boundingBox.max.y).toBeLessThan(tec.cad.position.z + tec.mesh.boundingBox.min.y)
    const grille = externalGeometry(device, "FAN_GRILLE").mesh.boundingBox
    expect(grille.max.y).toBeLessThan(cad.position.z + mesh.boundingBox.min.y)
    expect(fanCable.path[fanCable.path.length - 1]).toEqual(fan.cableEndPoint)
    // The unpublished cable exit is illustrative, but must meet the frame.
    for (const [i, axis] of (["x", "z", "y"] as const).entries()) {
      expect(fanCable.fanPoint[i]!).toBeGreaterThanOrEqual(fan.position[i]! + mesh.boundingBox.min[axis])
      expect(fanCable.fanPoint[i]!).toBeLessThanOrEqual(fan.position[i]! + mesh.boundingBox.max[axis])
    }
    expect(fanCable.conductors.map(c => ({ pin: c.pin, signal: c.signal, color: c.colorName, boardConnected: c.boardConnected }))).toEqual(details.wireMap)
    const connector = device.db.source_component.list().find(part => part.name === fanCable.boardConnector)!
    const header = device.db.pcb_component.list().find(part => part.source_component_id === connector.source_component_id)!
    const locator = device.db.pcb_hole.list().find(hole => hole.pcb_component_id === header.pcb_component_id)!
    expect(locator.hole_shape === "circle" && locator.hole_diameter).toBe(1.25)
    expect(fanCable.locatorPoint[0]).toBeCloseTo(locator.x, 5)
    expect(fanCable.locatorPoint[1]).toBeCloseTo(locator.y, 5)
    const cable = externalGeometry(device, fanCable.partName)
    const pins = new Map(electricalSignature(device).map(json => {
      const pin = JSON.parse(json) as { name: string; pin: number; nets: string[] }
      return [`${pin.name}.${pin.pin}`, pin.nets] as const
    }))
    for (const conductor of fanCable.conductors) {
      const pin = Number(conductor.pin.slice(3))
      const sourcePort = device.db.source_port.list().find(port => port.source_component_id === connector.source_component_id && port.pin_number === pin)!
      const physicalPort = device.db.pcb_port.list().find(port => port.source_port_id === sourcePort.source_port_id)!
      expect(conductor.boardPoint[0]).toBeCloseTo(physicalPort.x, 5)
      expect(conductor.boardPoint[1]).toBeCloseTo(physicalPort.y, 5)
      expect(pins.get(`${fanCable.boardConnector}.${pin}`)).toEqual(conductor.boardConnected ? [conductor.signal] : [])
      expect(Boolean(sourcePort.do_not_connect)).toBe(!conductor.boardConnected)
      const vertices = cable.mesh.triangles.filter(triangle => {
        const color = triangle.material?.color
        return Array.isArray(color) && conductor.color.every((value, i) => Math.abs(color[i]! - value) < 1e-6)
      }).flatMap(triangle => triangle.vertices)
      expect(vertices.length).toBeGreaterThan(0)
      for (const point of conductor.path) expect(nearPoint(vertices, { point, radius: 0.36, origin: cable.cad.position })).toBe(true)
    }
    const sleeve = cable.mesh.triangles.filter(triangle => {
      const color = triangle.material?.color
      return Array.isArray(color) && [0.05, 0.055, 0.06].every((value, i) => Math.abs(color[i]! - value) < 1e-6)
    }).flatMap(triangle => triangle.vertices)
    for (const point of fanCable.path) expect(nearPoint(sleeve, { point, radius: 1.61, origin: cable.cad.position })).toBe(true)
    // The plug's long side must follow the actual header pin row after rotation.
    const plug = cable.mesh.triangles.filter(triangle => {
      const color = triangle.material?.color
      return Array.isArray(color) && [0.77, 0.74, 0.64].every((value, i) => Math.abs(color[i]! - value) < 1e-6)
    }).flatMap(triangle => triangle.vertices)
    expect(plug.length).toBeGreaterThan(0)
    const [first, last] = [1, 4].map(pin => {
      const port = device.db.source_port.list().find(port => port.source_component_id === connector.source_component_id && port.pin_number === pin)!
      return device.db.pcb_port.list().find(p => p.source_port_id === port.source_port_id)!
    })
    const distance = Math.hypot(last!.x - first!.x, last!.y - first!.y)
    const axis = [(last!.x - first!.x) / distance, (last!.y - first!.y) / distance]
    const span = (values: number[]) => Math.max(...values) - Math.min(...values)
    expect(span(plug.map(v => v.x * axis[0]! + v.z * axis[1]!))).toBeCloseTo(10.2, 5)
    expect(span(plug.map(v => -v.x * axis[1]! + v.z * axis[0]!))).toBeLessThan(5)
    const pathLength = (path: number[][]) => path.slice(1).reduce((sum, point, i) =>
      sum + Math.hypot(...point.map((value, axis) => value - path[i]![axis]!)), 0)
    const cableLength = pathLength(fanCable.path) + Math.max(...fanCable.conductors.map(c => pathLength(c.path)))
    expect(cableLength).toBeLessThanOrEqual(fanCable.cableLengthMm)
    expect(cableLength).toBeGreaterThan(100)
  })
})
