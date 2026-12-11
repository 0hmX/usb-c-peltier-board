import { beforeAll, expect, test } from "bun:test"
import { runAllNetlistChecks, runAllSchematicChecks } from "@tscircuit/checks"
import { Circuit } from "tscircuit"
import Rev2Power from "../rev2/power"

const circuit = new Circuit({ platform: { partsEngineDisabled: true } })
circuit.pcbDisabled = true
const { db } = circuit

beforeAll(async () => {
  circuit.add(<Rev2Power />)
  await circuit.renderUntilSettled()
}, 60_000)

function pinNets(component: string, pin: number) {
  const part = db.source_component.list().find(part => part.name === component)!
  const port = db.source_port.list().find(port => port.source_component_id === part.source_component_id &&
    port.pin_number === pin)!
  const ids = new Set(db.source_trace.list().filter(trace => trace.connected_source_port_ids.includes(port.source_port_id))
    .flatMap(trace => trace.connected_source_net_ids))
  return db.source_net.list().filter(net => ids.has(net.source_net_id)).map(net => net.name).sort()
}

test("power schematic renders its sheets and passes native netlist and schematic checks", async () => {
  const json = circuit.getCircuitJson()
  const native = [...await runAllNetlistChecks(structuredClone(json)), ...await runAllSchematicChecks(structuredClone(json))]
  expect(json.filter(item => item.type.endsWith("_error"))).toEqual([])
  expect(native).toEqual([])
  expect(db.schematic_sheet.list()).toHaveLength(16)
  expect(db.schematic_component.list().filter(item => !item.schematic_sheet_id)).toEqual([])
  expect(db.schematic_component.list()).toHaveLength(db.source_component.list().length)
}, 60_000)

const sharedUnused: Record<string, number[]> = {
  J_PD: [4, 5, 6, 11, 12, 13],
  U_EFUSE: [13, 14, 16, 19, 20, 21, 22, 23, 24],
  U_PD: [2, 6, 7, 8, 9, 10, 11, 14, 18, 19, 21],
  U_AUX: [4],
  U_3V3: [4],
  U_FAN_TACH: [1],
  U_LOOP: [1],
  U_HB_INV: [1],
  U_HB_QUAL: [1],
  D_LINK_PRESENT: [1, 2, 5],
}
const channelUnused: Record<string, number[]> = {
  U_DRV_A: [5], U_DRV_B: [5], U_MON_A: [3], U_MON_B: [3], U_DIR: [3],
  U_POL_B: [1], U_EN_N: [1],
  U_REARM_INV: [1], U_REARM_CLK: [1], U_CLAMP: [1],
}

test("each IC pin lands on one net except datasheet NC pins and the documented unused functions", () => {
  const missing: string[] = []
  for (const part of db.source_component.list()) {
    const name = part.name
    const short = name.replace(/^CH[12]_/, "")
    const unused = sharedUnused[name] ?? channelUnused[short] ??
      (name === "D_CC" || name.startsWith("D_LINK_") ? [1, 2] : [])
    for (const port of db.source_port.list().filter(port => port.source_component_id === part.source_component_id)) {
      const pin = port.pin_number
      if (pin === undefined && name === "J_PD" && /^pin17_internal_[1-3]$/.test(port.name ?? "")) continue
      const nets = pinNets(name, pin!)
      if (nets.length !== (unused.includes(pin!) ? 0 : 1)) missing.push(`${name}.${pin}: ${nets.join(", ")}`)
    }
  }
  expect(missing).toEqual([])
  expect(pinNets("J_PD", 17)).toEqual(["GND"])
  const usb = db.source_component.list().find(part => part.name === "J_PD")!
  const shield = db.source_port.list().filter(port => port.source_component_id === usb.source_component_id &&
    port.port_hints?.includes("pin17"))
  expect(shield).toHaveLength(4)
  expect(db.source_component_internal_connection.list().map(group => group.source_port_ids))
    .toContainEqual(shield.map(port => port.source_port_id))
})

test("link contacts follow the architecture pinout and both return contacts directly join ground", async () => {
  const architecture = await Bun.file(new URL("../docs/rev2/architecture.md", import.meta.url)).text()
  const table = architecture.split("## Power-to-control cable")[1].split("## Probe strip")[0]
  const rows = [...table.matchAll(/^\| (\d+) \| ([A-Z0-9_]+) \|/gm)]
  expect(rows).toHaveLength(20)
  const pins = db.source_port.list().filter(port => port.source_component_id ===
    db.source_component.list().find(part => part.name === "J_LINK")!.source_component_id)
  for (const [, ordinal, signal] of rows) {
    const pin = Number(ordinal)
    expect(pins.find(port => port.pin_number === pin)?.name).toBe(signal)
    expect(pinNets("J_LINK", pin)).toEqual([signal === "GND_A" || signal === "GND_B" ? "GND" : signal])
  }
})

test("the two channels have identical part and net assignments apart from their address straps", () => {
  const snapshot = (channel: number) => {
    const prefix = `CH${channel}_`
    return db.source_component.list().filter(part => part.name.startsWith(prefix)).map(part => [
      part.name.slice(prefix.length),
      part.supplier_part_numbers,
      db.source_port.list().filter(port => port.source_component_id === part.source_component_id)
        .sort((a, b) => a.pin_number! - b.pin_number!)
        .map(port => {
          const pin = port.pin_number!
          if (part.manufacturer_part_number === "INA226AIDGSR" && pin === 2) return ["A0_STRAP"]
          return pinNets(part.name, pin).map(net => net.startsWith(prefix) ? net.slice(prefix.length) : net)
        }),
    ])
  }
  expect(snapshot(1)).toEqual(snapshot(2))
})

test("each hardware PWM watchdog still gates its own latch and driver permission", () => {
  for (const ch of ["CH1", "CH2"]) {
    expect(pinNets(`${ch}_U_PWM_WD`, 2)).toEqual([`${ch}_PWM`])
    expect(pinNets(`${ch}_U_PWM_WD`, 5)).toEqual([`${ch}_PWM_OK`])
    expect(pinNets(`${ch}_U_PWM_OR_OFF`, 1)).toEqual([`${ch}_PWM_OK`])
    expect(pinNets(`${ch}_U_PERMISSION`, 2)).toEqual([`${ch}_PWM_OK`])
    expect(pinNets(`${ch}_U_LATCH`, 6)).toEqual([`${ch}_SAFE`])
  }
})

test("AP33772S and the four INA226 address straps select 0x52 and 0x40–0x43", () => {
  const strap = ["GND", "LOGIC_3V3", "LOCAL_SDA", "LOCAL_SCL"]
  const ina226 = db.source_component.list().filter(part => part.manufacturer_part_number === "INA226AIDGSR")
  const ap = db.source_component.list().filter(part => part.manufacturer_part_number === "AP33772SDKZ-13-FA01")
  expect(ap.map(part => part.name)).toEqual(["U_PD"])
  expect(pinNets("U_PD", 4)).toEqual(["PD_SDA"])
  expect(pinNets("U_PD", 5)).toEqual(["PD_SCL"])
  const addresses = [0x52, ...ina226.map(part => {
    const [a1] = pinNets(part.name, 1)
    const [a0] = pinNets(part.name, 2)
    expect(pinNets(part.name, 4)).toEqual(["LOCAL_SDA"])
    expect(pinNets(part.name, 5)).toEqual(["LOCAL_SCL"])
    return 0x40 + 4 * strap.indexOf(a1) + strap.indexOf(a0)
  })]
  expect(addresses).toEqual([0x52, 0x40, 0x41, 0x42, 0x43])
  expect(new Set(addresses).size).toBe(5)
})
