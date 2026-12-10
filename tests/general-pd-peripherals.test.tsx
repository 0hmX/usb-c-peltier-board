import { beforeAll, describe, expect, test } from "bun:test"
import { computeGapBetweenCopper } from "@tscircuit/circuit-json-util"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"
import routingData from "../src/board/routing-data.json"

import { generalPd, loadGeneralPd } from "./helpers/general-pd-fixture"
import { component } from "./helpers/component"
import { sourcePin } from "./helpers/source-pin"
import { physicalPin } from "./helpers/physical-pin"
import { pinNet } from "./helpers/pin-net"
import { resistance } from "./helpers/resistance"
import { capacitance } from "./helpers/capacitance"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

describe("general USB-C PD Peltier driver", () => {
  test("the hardware CC loop measures a series shunt and the converter has both bootstrap paths", () => {
    expect(component("U_DRIVER").manufacturer_part_number).toBe("TPS55289RYQR")
    expect(resistance("R_SENSE")).toBeCloseTo(0.01, 6)
    expect(pinNet("U_DRIVER", 11)).toBe("DRIVER_OUT")
    expect(pinNet("R_SENSE", 1)).toBe("DRIVER_OUT")
    expect(pinNet("R_SENSE", 2)).toBe("TEC_POS")
    for (const [name, rail, sense, pin] of [
      ["R_ISP_FILTER", "DRIVER_OUT", "DRIVER_ISP", 12],
      ["R_ISN_FILTER", "TEC_POS", "DRIVER_ISN", 13],
    ] as const) {
      expect(resistance(name)).toBe(10)
      expect(pinNet(name, 1)).toBe(rail)
      expect(pinNet(name, 2)).toBe(sense)
      expect(pinNet("U_DRIVER", pin)).toBe(sense)
    }
    expect(pinNet("C_CURRENT_FILTER", 1)).toBe("DRIVER_ISP")
    expect(pinNet("C_CURRENT_FILTER", 2)).toBe("DRIVER_ISN")
    expect(pinNet("L_OUT", 1)).toBe("DRIVER_SW1")
    expect(pinNet("L_OUT", 2)).toBe("DRIVER_SW2")
    for (const [name, bootPin, switchPin, bootNet, switchNet] of [
      ["C_DRIVER_BOOT1", 20, 8, "DRIVER_BOOT1", "DRIVER_SW1"],
      ["C_DRIVER_BOOT2", 19, 10, "DRIVER_BOOT2", "DRIVER_SW2"],
    ] as const) {
      expect(pinNet("U_DRIVER", bootPin)).toBe(bootNet)
      expect(pinNet("U_DRIVER", switchPin)).toBe(switchNet)
      expect(pinNet(name, 1)).toBe(bootNet)
      expect(pinNet(name, 2)).toBe(switchNet)
    }
    expect(pinNet("U_DRIVER", 2)).toBe("GND") // Physical address strap: 0x75.
    expect(pinNet("U_DRIVER", 15)).toBe("DRIVER_COMP")
    expect(pinNet("R_COMP", 1)).toBe("DRIVER_COMP")
    expect(pinNet("R_COMP", 2)).toBe("DRIVER_COMP_ZERO")
    expect(pinNet("C_COMP_ZERO", 1)).toBe("DRIVER_COMP_ZERO")
    expect(pinNet("C_COMP_ZERO", 2)).toBe("GND")
    expect(pinNet("C_COMP_POLE", 1)).toBe("DRIVER_COMP")
    expect(pinNet("C_COMP_POLE", 2)).toBe("GND")
  })

  test("fixed 12 V fan power is qualified-PD-only and matches the keyed PC fan header", () => {
    expect(component("U_FAN").manufacturer_part_number).toBe("LMR50410XDBVR")
    expect(component("U_FAN").supplier_part_numbers?.jlcpcb).toEqual(["C2841056"])
    // EN follows the qualified input, so MCU reset/TEC Off cannot turn cooling off.
    for (const pin of [4, 5]) expect(pinNet("U_FAN", pin)).toBe("VBUS_QUALIFIED")
    expect(pinNet("U_FAN", 2)).toBe("GND")
    expect(pinNet("U_FAN", 6)).toBe("FAN_SW")
    expect(pinNet("U_FAN", 1)).toBe("FAN_BOOT")
    expect(pinNet("C_FAN_BOOT", 1)).toBe("FAN_BOOT")
    expect(pinNet("C_FAN_BOOT", 2)).toBe("FAN_SW")
    expect(capacitance("C_FAN_BOOT")).toBeCloseTo(100e-9, 12)
    expect(pinNet("L_FAN", 1)).toBe("FAN_SW")
    expect(pinNet("L_FAN", 2)).toBe("FAN_12V")
    const coil = component("L_FAN")
    expect(Number("inductance" in coil && coil.inductance)).toBeCloseTo(33e-6, 12)
    expect(coil.manufacturer_part_number).toBe("SWPA8040S330MT")

    expect(pinNet("U_FAN", 3)).toBe("FAN_FB")
    expect(pinNet("R_FAN_FB_TOP", 1)).toBe("FAN_12V")
    expect(pinNet("R_FAN_FB_TOP", 2)).toBe("FAN_FB")
    expect(pinNet("R_FAN_FB_BOTTOM", 1)).toBe("FAN_FB")
    expect(pinNet("R_FAN_FB_BOTTOM", 2)).toBe("GND")
    expect(resistance("R_FAN_FB_TOP")).toBe(110_000)
    expect(resistance("R_FAN_FB_BOTTOM")).toBe(10_000)
    // TI's 1 V reference sets the fan rail independently of programmable TEC voltage.
    expect(1 + resistance("R_FAN_FB_TOP") / resistance("R_FAN_FB_BOTTOM")).toBeCloseTo(12, 6)
    for (const [name, rail, farads, minRating] of [
      ["C_FAN_IN", "VBUS_QUALIFIED", 10e-6, 25],
      ["C_FAN_IN_HF", "VBUS_QUALIFIED", 100e-9, 25],
      ["C_FAN_OUT1", "FAN_12V", 22e-6, 16],
      ["C_FAN_OUT2", "FAN_12V", 22e-6, 16],
    ] as const) {
      expect(pinNet(name, 1)).toBe(rail)
      expect(pinNet(name, 2)).toBe("GND")
      expect(capacitance(name)).toBeCloseTo(farads, 10)
      const capacitor = component(name)
      expect("max_voltage_rating" in capacitor && capacitor.max_voltage_rating).toBeGreaterThanOrEqual(minRating)
    }

    expect(component("J_FAN").manufacturer_part_number).toBe("470531000")
    expect(component("J_FAN").supplier_part_numbers?.jlcpcb).toEqual(["C240840"])
    expect(pinNet("J_FAN", 1)).toBe("GND")
    expect(pinNet("J_FAN", 2)).toBe("FAN_12V_OUT")
    expect(pinNet("J_FAN", 4)).toBeUndefined()
    expect(sourcePin("J_FAN", 4).do_not_connect).toBe(true)
    // Check actual drilled contacts: the rotated keyed header presents GND,
    // +12 V, tach, PWM in ascending X order at the official 2.54 mm pitch.
    const contacts = [1, 2, 3, 4].map(pin => physicalPin("J_FAN", pin))
    const holes = generalPd.circuit.db.pcb_plated_hole.list().filter(hole =>
      contacts.some(port => port.pcb_port_id === hole.pcb_port_id))
    expect(holes).toHaveLength(4)
    for (let i = 0; i < contacts.length; i++) {
      const contact = contacts[i]!
      expect(contact.y).toBeCloseTo(contacts[0]!.y, 5)
      if (i) expect(contact.x - contacts[i - 1]!.x).toBeCloseTo(2.54, 5)
      const hole = holes.find(hole => hole.pcb_port_id === contact.pcb_port_id)!
      expect(hole.x).toBeCloseTo(contact.x, 6)
      expect(hole.y).toBeCloseTo(contact.y, 6)
      expect("hole_diameter" in hole && hole.hole_diameter).toBeCloseTo(1.02, 5)
    }
  })

  test("the fan tach is filtered and translated before GPIO10", () => {
    expect(pinNet("J_FAN", 3)).toBe("FAN_TACH_RAW")
    expect(sourcePin("U_MCU", 13).name).toBe("GPIO10")
    expect(pinNet("U_MCU", 13)).toBe("FAN_TACH")
    expect(pinNet("D_FAN_TACH_ESD", 1)).toBe("FAN_TACH_RAW")
    expect(pinNet("D_FAN_TACH_ESD", 2)).toBe("GND")
    expect(pinNet("D_FAN_TACH_ISOLATE", 2)).toBe("CTRL_3V3")
    expect(pinNet("D_FAN_TACH_ISOLATE", 1)).toBe(pinNet("R_FAN_TACH_PULLUP", 1))
    expect(pinNet("R_FAN_TACH_PULLUP", 2)).toBe("FAN_TACH_RAW")
    expect(pinNet("R_FAN_TACH_SERIES", 1)).toBe("FAN_TACH_RAW")
    expect(pinNet("R_FAN_TACH_SERIES", 2)).toBe("FAN_TACH_FILTERED")
    expect(pinNet("C_FAN_TACH_FILTER", 1)).toBe("FAN_TACH_FILTERED")
    expect(pinNet("C_FAN_TACH_FILTER", 2)).toBe("GND")
    expect(pinNet("Q_FAN_TACH", 1)).toBe("FAN_TACH_FILTERED")
    expect(component("D_FAN_TACH_GATE").supplier_part_numbers?.jlcpcb).toEqual(["C14643"])
    expect(pinNet("D_FAN_TACH_GATE", 1)).toBe("FAN_TACH_FILTERED")
    expect(pinNet("D_FAN_TACH_GATE", 2)).toBe("GND")
    expect(pinNet("Q_FAN_TACH", 2)).toBe("GND")
    expect(pinNet("Q_FAN_TACH", 3)).toBe("FAN_TACH")
    expect(pinNet("R_FAN_TACH_DRAIN", 1)).toBe("CTRL_3V3")
    expect(pinNet("R_FAN_TACH_DRAIN", 2)).toBe("FAN_TACH")
    const series = resistance("R_FAN_TACH_SERIES")
    const pullup = resistance("R_FAN_TACH_PULLUP")
    const cap = capacitance("C_FAN_TACH_FILTER")
    expect(1 / (2 * Math.PI * (series + pullup) * cap)).toBeGreaterThan(1_000)
    expect(1 / (2 * Math.PI * series * cap)).toBeLessThan(2_000)
  })

  test("each keyed probe has its own current-limited supply and two-channel ESD clamp", () => {
    for (const [side, mcuPin, jlc, count, pitch] of [
      ["HOT", 11, "C131339", 3, 2], ["COLD", 12, "C264994", 4, 2.5],
    ] as const) {
      const connector = `J_${side}_SENSOR`
      const sensorSignal = `${side}_SENSOR_DATA`, mcuSignal = `${side}_DATA_MCU`, supply = `${side}_PROBE_3V3`
      expect(component(connector).supplier_part_numbers?.jlcpcb).toEqual([jlc])
      expect(pinNet(connector, 1)).toBe(supply)
      expect(pinNet(connector, 2)).toBe(sensorSignal)
      expect(pinNet(connector, 3)).toBe("GND")
      if (count === 4) expect(pinNet(connector, 4)).toBeUndefined()
      expect(pinNet("U_MCU", mcuPin)).toBe(mcuSignal)
      expect(resistance(`R_${side}_SERIES`)).toBe(100)
      expect(pinNet(`R_${side}_SERIES`, 1)).toBe(mcuSignal)
      expect(pinNet(`R_${side}_SERIES`, 2)).toBe(sensorSignal)
      expect(resistance(`R_${side}_PULLUP`)).toBe(4_700)
      expect(pinNet(`R_${side}_PULLUP`, 1)).toBe("CTRL_3V3")
      expect(pinNet(`R_${side}_PULLUP`, 2)).toBe(sensorSignal)
      expect(component(`R_${side}_LIMIT`).supplier_part_numbers?.jlcpcb).toEqual(["C1870099"])
      expect(resistance(`R_${side}_LIMIT`)).toBe(100)
      expect(pinNet(`R_${side}_LIMIT`, 1)).toBe("CTRL_3V3")
      expect(pinNet(`R_${side}_LIMIT`, 2)).toBe(supply)
      expect(capacitance(`C_${side}_SENSOR`)).toBeCloseTo(100e-9, 12)
      expect(pinNet(`C_${side}_SENSOR`, 1)).toBe(supply)
      expect(pinNet(`C_${side}_SENSOR`, 2)).toBe("GND")
      const clamp = `U_${side}_ESD`
      expect(component(clamp).supplier_part_numbers?.jlcpcb).toEqual(["C84276"])
      expect(pinNet(clamp, 1)).toBe(supply)
      expect(pinNet(clamp, 2)).toBe(sensorSignal)
      expect(pinNet(clamp, 3)).toBe("GND")
      const contacts = Array.from({ length: count }, (_, i) => physicalPin(connector, i + 1))
      const holes = generalPd.circuit.db.pcb_plated_hole.list().filter(hole =>
        contacts.some(port => port.pcb_port_id === hole.pcb_port_id))
      expect(holes).toHaveLength(count)
      for (const [i, contact] of contacts.entries()) {
        const hole = holes.find(hole => hole.pcb_port_id === contact.pcb_port_id)!
        expect(hole.x).toBeCloseTo(contact.x, 6)
        expect(hole.y).toBeCloseTo(contact.y, 6)
        if (i) expect(Math.hypot(contact.x - contacts[i - 1]!.x, contact.y - contacts[i - 1]!.y)).toBeCloseTo(pitch, 3)
      }
      for (const [connectorPin, clampPin] of [[1, 1], [2, 2]] as const) {
        const port = physicalPin(connector, connectorPin), guard = physicalPin(clamp, clampPin)
        const connectorLand = holes.find(hole => hole.pcb_port_id === port.pcb_port_id)!
        const clampLand = generalPd.circuit.db.pcb_smtpad.list().find(pad => pad.pcb_port_id === guard.pcb_port_id)!
        expect(computeGapBetweenCopper(connectorLand, clampLand)).toBeLessThanOrEqual(3)
        const net = connectorPin === 1 ? supply : sensorSignal
        const entry = routingData.routes.find(({ route, net: routeNet }) => {
          const first = route[0], last = route[route.length - 1]
          return routeNet === net && first && last &&
            ([first, last].some(point => Math.hypot(point.x - port.x, point.y - port.y) < 0.001) &&
            [first, last].some(point => Math.hypot(point.x - guard.x, point.y - guard.y) < 0.001))
        })?.route ?? []
        expect(entry.length).toBeGreaterThan(1)
        expect(entry.every(point => point.route_type === "wire" && point.layer === "top")).toBe(true)
        const length = entry.slice(1).reduce((sum, point, i) =>
          sum + Math.hypot(point.x - entry[i]!.x, point.y - entry[i]!.y), 0)
        expect(length).toBeLessThanOrEqual(side === "HOT" ? 3 : 4.75)
      }
    }
    // Read-ROM is valid for one device per port: no direct HOT/COLD bus bridge.
    expect(generalPd.union.root(sourcePin("J_HOT_SENSOR", 2).source_port_id)).not.toBe(
      generalPd.union.root(sourcePin("J_COLD_SENSOR", 2).source_port_id))
    expect(generalPd.union.root(sourcePin("U_MCU", 11).source_port_id)).not.toBe(
      generalPd.union.root(sourcePin("U_MCU", 12).source_port_id))
  })

  test("the open interlock independently biases the enable clamp on and reports high at GPIO11", () => {
    expect(pinNet("U_MCU", 14)).toBe("INTERLOCK_OK")
    expect(resistance("R_INTERLOCK_PULLUP")).toBe(10_000)
    expect(resistance("R_LOOP_BASE_OFF")).toBe(2_200)
    expect(pinNet("D_INTERLOCK_ESD", 1)).toBe("INTERLOCK_LOOP")
    expect(pinNet("D_INTERLOCK_ESD", 2)).toBe("INTERLOCK_RETURN")
    expect(pinNet("D_INTERLOCK_ESD", 3)).toBe("GND")
    expect(pinNet("D_INTERLOCK_ISOLATE", 3)).toBe("INTERLOCK_CLOSED_N")
    expect(pinNet("D_INTERLOCK_ISOLATE", 1)).toBe("INTERLOCK_BASE")
    expect(pinNet("D_INTERLOCK_ISOLATE", 2)).toBe("INTERLOCK_SENSE")
    expect(pinNet("R_INTERLOCK_SENSE", 1)).toBe("INTERLOCK_OK")
    expect(pinNet("R_INTERLOCK_SENSE", 2)).toBe("INTERLOCK_SENSE")
    expect(capacitance("C_INTERLOCK_SENSE")).toBeCloseTo(100e-9, 12)
    expect(pinNet("C_INTERLOCK_SENSE", 1)).toBe("INTERLOCK_OK")
    expect(pinNet("C_INTERLOCK_SENSE", 2)).toBe("GND")
    expect(generalPd.circuit.db.source_component.list().some(part => part.name === "TP_EN")).toBe(false)
    expect(pinNet("R_INTERLOCK_BIAS", 1)).toBe("VBUS_QUALIFIED")
    expect(pinNet("R_INTERLOCK_BIAS", 2)).toBe("INTERLOCK_BASE")
    expect(pinNet("Q_INTERLOCK_KILL", 1)).toBe("INTERLOCK_BASE")
    expect(resistance("R_INTERLOCK_KILL_OFF")).toBe(100_000)
    expect(pinNet("R_INTERLOCK_KILL_OFF", 1)).toBe("INTERLOCK_BASE")
    expect(pinNet("R_INTERLOCK_KILL_OFF", 2)).toBe("GND")
    expect(resistance("R_KILL_RESET")).toBe(4_700)
  })
})
