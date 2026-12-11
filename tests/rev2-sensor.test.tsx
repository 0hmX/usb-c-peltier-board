import { beforeAll, expect, test } from "bun:test"
import { Circuit } from "tscircuit"
import SensorStrip from "../rev2/sensor/sensor"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import { sourceConnectivity } from "./helpers/source-connectivity"
import { pinGroupNets } from "./helpers/pin-group-nets"

const circuit = new Circuit({ platform: { partsEngineDisabled: true } })
let groups: ReturnType<typeof sourceConnectivity>["groups"]

beforeAll(async () => {
  circuit.add(<SensorStrip />)
  await circuit.renderUntilSettled()
  groups = sourceConnectivity(circuit.getCircuitJson()).groups
}, FIXTURE_RENDER_TIMEOUT)

test("sensor strip renders four schematic sheets with all required IC pins wired", () => {
  expect(circuit.getCircuitJson().filter(item => item.type.endsWith("_error"))).toEqual([])
  expect(circuit.db.schematic_sheet.list().map(sheet => sheet.name).sort()).toEqual(["ADC", "CH1", "CH2", "QWIIC"])

  for (const [name, pinCount] of [["U1", 17], ["U2", 17], ["U3", 10], ["U4", 16]] as const) {
    const component = circuit.db.source_component.list().find(part => part.name === name)!
    expect(component).toBeDefined()
    const pins = circuit.db.source_port.list().filter(pin => pin.source_component_id === component.source_component_id)
    expect(pins.map(pin => pin.pin_number).sort((a, b) => a! - b!))
      .toEqual(Array.from({ length: pinCount }, (_, i) => i + 1))
    for (const pin of pins) {
      const key = `${name}.${pin.pin_number}`
      expect(groups.find(group => group.ports.includes(key))?.ports.length).toBeGreaterThan(1)
      expect(circuit.db.schematic_port.list().some(port => port.source_port_id === pin.source_port_id)).toBe(true)
      expect(circuit.db.pcb_port.list().some(port => port.source_port_id === pin.source_port_id)).toBe(true)
    }
  }
})

test("Qwiic pinout and ADS1219 straps reserve distinct rev-2 addresses", () => {
  const nets = (pin: string) => pinGroupNets(groups, pin)
  const strapValue = (pin: string) => ["GND", "V3V3", "SDA", "SCL"].indexOf(nets(pin)?.[0] ?? "")
  for (const connector of ["J5", "J6"]) {
    expect([1, 2, 3, 4].map(pin => nets(`${connector}.${pin}`)))
      .toEqual([["GND"], ["V3V3"], ["SDA"], ["SCL"]])
  }
  const adsAddresses = [1, 2].map(index => {
    expect(nets(`U${index}.13`)).toEqual(["SDA"])
    expect(nets(`U${index}.14`)).toEqual(["SCL"])
    expect(nets(`U${index}.15`)).toEqual(nets(`R${index}01.1`))
    const strap = circuit.db.source_component.list().find(part => part.name === `R${index}01`)
    expect(strap).toMatchObject({ resistance: 0 })
    return 0x40 + 4 * strapValue(`U${index}.16`) + strapValue(`R${index}01.2`)
  })
  expect(adsAddresses).toEqual([0x44, 0x45])
  expect(nets("U3.8")).toEqual(["SCL"])
  expect(nets("U3.9")).toEqual(["SDA"])
  // 0x49 is fixed on the TCA9537. The last five addresses belong to the private Power bus.
  const addresses = [...adsAddresses, 0x49, 0x40, 0x41, 0x42, 0x43, 0x52]
  expect(new Set(addresses).size).toBe(addresses.length)
})

test("four identical probe front ends terminate at independent differential inputs", () => {
  const parts = circuit.db.source_component.list()
  for (let port = 1; port <= 4; port++) {
    const channel = port <= 2 ? 1 : 2
    const [ainPlus, ainMinus] = port % 2 === 1 ? [9, 8] : [5, 4]
    const [swSense, swReturn, swOut] = [[2, 3, 4], [5, 6, 7], [11, 10, 9], [14, 13, 12]][port - 1]!
    const edges = {
      FP: [`J${port}.1`, `D${port}.1`, `R${port}1.2`],
      SP: [`J${port}.2`, `D${port}.2`, `R${port}3.2`, `R${port}5.1`],
      SN: [`J${port}.3`, `D${port}.4`, `R${port}4.2`, `R${port}6.1`],
      FN: [`J${port}.4`, `D${port}.5`, `R${port}2.1`, `R${port}7.1`],
      P: [`R${port}5.2`, `C${port}1.1`, `U${channel}.${ainPlus}`],
      N: [`U4.${swOut}`, `C${port}2.1`, `U${channel}.${ainMinus}`],
      S: [`R${port}6.2`, `U4.${swSense}`],
      R: [`R${port}7.2`, `U4.${swReturn}`],
    }
    for (const [net, pins] of Object.entries(edges)) {
      expect(groups.find(group => group.nets.includes(`P${port}_${net}`))).toEqual({
        nets: [`P${port}_${net}`], ports: pins.sort(),
      })
    }
    for (const [i, value] of [10_000, 0, 2_200_000, 2_200_000, 1_000, 1_000, 1_000].entries()) {
      expect(parts.find(part => part.name === `R${port}${i + 1}`)).toMatchObject({ resistance: value })
    }
    for (const pin of [`R${port}1.1`, `R${port}3.1`, `R${port}4.1`]) expect(pinGroupNets(groups, pin)).toEqual(["EXC"])
    for (const pin of [`R${port}2.2`, `D${port}.3`, `D${port}.8`, `C${port}1.2`, `C${port}2.2`]) {
      expect(pinGroupNets(groups, pin)).toEqual(["GND"])
    }
    for (const i of [1, 2]) {
      expect(parts.find(part => part.name === `C${port}${i}`)).toMatchObject({ capacitance: 1e-8 })
    }
  }
})

test("PT100 population changes only the selected port's feed and return values", async () => {
  const mixed = new Circuit({ platform: { partsEngineDisabled: true } })
  mixed.add(<SensorStrip pt100Ports={[2]} />)
  await mixed.renderUntilSettled()
  expect(mixed.getCircuitJson().filter(item => item.type.endsWith("_error"))).toEqual([])
  expect(sourceConnectivity(mixed.getCircuitJson()).groups).toEqual(groups)
  const parts = mixed.db.source_component.list()
  expect(parts.find(part => part.name === "R21")).toMatchObject({ resistance: 4420 })
  expect(parts.find(part => part.name === "R22")).toMatchObject({ resistance: 2000 })
  expect(parts.find(part => part.name === "R11")).toMatchObject({ resistance: 10_000 })
  expect(parts.find(part => part.name === "R12")).toMatchObject({ resistance: 0 })
}, FIXTURE_RENDER_TIMEOUT)
