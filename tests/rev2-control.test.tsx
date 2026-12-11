import { beforeAll, expect, test } from "bun:test"
import { Circuit } from "tscircuit"
import ControlModule from "../rev2/control/index"

let circuit: InstanceType<typeof Circuit>

beforeAll(async () => {
  circuit = new Circuit({ platform: { partsEngineDisabled: true } })
  circuit.add(<ControlModule />)
  await circuit.renderUntilSettled()
}, 30_000)

function portsFor(ref: string) {
  const part = circuit.db.source_component.list().find(part => part.name === ref)
  expect(part, ref).toBeDefined()
  return circuit.db.source_port.list().filter(port => port.source_component_id === part!.source_component_id)
}

function pinNets(portId: string) {
  const netIds = new Set(circuit.db.source_trace.list()
    .filter(trace => trace.connected_source_port_ids.includes(portId))
    .flatMap(trace => trace.connected_source_net_ids ?? []))
  return circuit.db.source_net.list().filter(net => netIds.has(net.source_net_id)).map(net => net.name)
}

test("Control renders its own 44 × 42 mm schematic and routed copper is absent", () => {
  const [board] = circuit.db.pcb_board.list()
  expect(circuit.db.pcb_board.list()).toHaveLength(1)
  expect([board!.width, board!.height]).toEqual([44, 42])
  expect(circuit.db.pcb_trace.list()).toHaveLength(0)
  expect(circuit.db.schematic_sheet.list().map(sheet => sheet.name).sort()).toEqual([
    "INTERLOCK", "LINK_SIGNALS", "LOGIC_POWER", "MCU_BOOT", "MCU_SIGNALS", "MCU_SUPPLY",
    "POWER_LINK", "PROGRAM_PROTECTION", "QWIIC", "USB_PROGRAM",
  ])
  expect(circuit.getCircuitJson()
    .filter(item => item.type.endsWith("_error") && !item.type.startsWith("pcb_"))
    .map(item => "message" in item ? item.message : item.type)).toEqual([])
})

test("all package pins are rendered and every required IC terminal has a real connection", () => {
  const mcu = portsFor("U_MCU")
  expect(mcu.map(port => port.pin_number).sort((a, b) => a! - b!))
    .toEqual(Array.from({ length: 57 }, (_, index) => index + 1))
  const drawn = new Set(circuit.db.schematic_port.list().map(port => port.source_port_id))
  const placed = new Set(circuit.db.pcb_port.list().map(port => port.source_port_id))
  for (const port of mcu) {
    expect(drawn.has(port.source_port_id), port.name).toBe(true)
    expect(placed.has(port.source_port_id), port.name).toBe(true)
  }
  expect(mcu.filter(port => port.do_not_connect).map(port => port.pin_number))
    .toEqual([16, 34, 35, 36, 37, 38, 39, 40, 41])

  const traces = circuit.db.source_trace.list()
  const portsOnNet = new Map<string, Set<string>>()
  for (const trace of traces) {
    for (const net of trace.connected_source_net_ids ?? []) {
      const ports = portsOnNet.get(net) ?? new Set<string>()
      for (const port of trace.connected_source_port_ids) ports.add(port)
      portsOnNet.set(net, ports)
    }
  }
  const floating: string[] = []
  const connectedNoConnects: string[] = []
  for (const part of circuit.db.source_component.list().filter(part => part.ftype === "simple_chip")) {
    for (const port of portsFor(part.name!)) {
      const connections = traces.filter(trace => trace.connected_source_port_ids.includes(port.source_port_id))
      const pin = `${part.name}.${port.name}`
      if (port.do_not_connect) {
        if (connections.length) connectedNoConnects.push(pin)
      } else if (!connections.some(trace =>
        trace.connected_source_port_ids.length > 1 ||
        trace.connected_source_net_ids?.some(net => (portsOnNet.get(net)?.size ?? 0) > 1),
      )) {
        floating.push(pin)
      }
    }
  }
  expect(floating).toEqual([])
  expect(connectedNoConnects).toEqual([])

  // Independent check against the RP2040 package pinout, including the thermal pad.
  const supplyPins = {
    CTRL_3V3: [1, 10, 22, 33, 42, 43, 44, 48, 49],
    RP_CORE_1V1: [23, 45, 50],
    GND: [19, 57],
    RP_USB_DM: [46],
    RP_USB_DP: [47],
    QSPI_SD3: [51], QSPI_SCLK: [52], QSPI_SD0: [53],
    QSPI_SD2: [54], QSPI_SD1: [55], QSPI_SS: [56],
  }
  for (const [net, pins] of Object.entries(supplyPins)) {
    for (const pin of pins) {
      expect(pinNets(mcu.find(port => port.pin_number === pin)!.source_port_id), `U_MCU pin ${pin}`)
        .toEqual([net])
    }
  }
})

test("all 20 JST PAD pins follow the architecture contract", async () => {
  const architecture = await Bun.file(new URL("../docs/rev2/architecture.md", import.meta.url)).text()
  const cableTable = architecture.split("## Power-to-control cable")[1]!.split("## Probe strip")[0]!
  const rows = [...cableTable.matchAll(/^\|\s*(\d+)\s*\|\s*([A-Z0-9_]+)\s*\|/gm)]
  const pins = portsFor("J_LINK")
  expect(rows).toHaveLength(20)
  expect(pins).toHaveLength(20)
  for (const [, number, name] of rows) {
    const port = pins.find(pin => pin.pin_number === Number(number))
    expect(port?.name, `J_LINK pin ${number}`).toBe(name!)
    const net = name === "GND_A" || name === "GND_B" ? "GND" : name!
    expect(pinNets(port!.source_port_id), `J_LINK pin ${number}`).toEqual([net])
  }
})
