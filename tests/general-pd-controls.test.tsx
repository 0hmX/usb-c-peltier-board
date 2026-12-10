import { beforeAll, describe, expect, test } from "bun:test"
import { FIXTURE_RENDER_TIMEOUT } from "./fixtures"

import { generalPd, loadGeneralPd } from "./helpers/general-pd-fixture"
import { component } from "./helpers/component"
import { pinNet } from "./helpers/pin-net"
import { resistance } from "./helpers/resistance"
import { capacitance } from "./helpers/capacitance"
import { directCapacitance } from "./helpers/direct-capacitance"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

describe("general USB-C PD Peltier driver", () => {
  test("reset and PD fault independently disable output while live logic has a 5 V driver bias", () => {
    expect(pinNet("U_DRIVER", 1)).toBe("DRIVER_ENABLE")
    expect(pinNet("R_DRIVER_EN_TOP", 1)).toBe("VBUS_QUALIFIED")
    expect(pinNet("R_DRIVER_EN_TOP", 2)).toBe("DRIVER_ENABLE")
    expect(pinNet("R_DRIVER_EN_BOTTOM", 1)).toBe("DRIVER_ENABLE")
    expect(pinNet("R_DRIVER_EN_BOTTOM", 2)).toBe("GND")
    const uvlo = 1.23 * (1 + resistance("R_DRIVER_EN_TOP") / resistance("R_DRIVER_EN_BOTTOM"))
    expect(uvlo).toBeGreaterThan(16)
    expect(uvlo).toBeLessThan(18.5)
    expect(pinNet("R_KILL_RESET", 1)).toBe("LOGIC_5V")
    expect(pinNet("R_KILL_RESET", 2)).toBe("DRIVER_KILL_BASE")
    expect(resistance("R_KILL_RESET")).toBe(4_700)
    expect(pinNet("U_MCU", 4)).toBe("MCU_DRIVER_PERMISSION") // GP2 defaults to an input; external pull-down holds OFF.
    expect(pinNet("R_KILL_DRIVE", 1)).toBe("MCU_DRIVER_PERMISSION")
    expect(pinNet("R_KILL_DRIVE", 2)).toBe("DRIVER_RELEASE_GATE")
    expect(resistance("R_KILL_DRIVE")).toBe(1_000)
    // The permission MOSFET defaults off even when the MCU's 3V3 rail fails.
    expect(pinNet("R_RELEASE_OFF", 1)).toBe("DRIVER_RELEASE_GATE")
    expect(pinNet("R_RELEASE_OFF", 2)).toBe("GND")
    expect(resistance("R_RELEASE_OFF")).toBe(100_000)
    expect(pinNet("Q_MCU_RELEASE", 1)).toBe("DRIVER_RELEASE_GATE")
    expect(pinNet("Q_MCU_RELEASE", 2)).toBe("GND")
    expect(pinNet("Q_MCU_RELEASE", 3)).toBe("DRIVER_KILL_BASE")
    for (const [name, base] of [["Q_MCU_KILL", "DRIVER_KILL_BASE"], ["Q_PD_FAULT", "PD_FAULT_BASE"]]) {
      expect(pinNet(name!, 1)).toBe(base)
      expect(pinNet(name!, 2)).toBe("GND")
      expect(pinNet(name!, 3)).toBe("DRIVER_ENABLE")
    }
    expect(pinNet("U_PD", 9)).toBe("PD_FAULT")
    expect(pinNet("R_FAULT_BASE", 1)).toBe("PD_FAULT")
    expect(pinNet("R_FAULT_BASE", 2)).toBe("PD_FAULT_BASE")

    // A fixed 3.3 V SKU here would not supply the driver's required external bias.
    expect(component("U_AUX").manufacturer_part_number).toBe("LMR50410Y5FQDBVRQ1")
    expect(pinNet("U_AUX", 5)).toBe("VBUS_FUSED")
    expect(pinNet("U_AUX", 3)).toBe("AUX_5V")
    expect(pinNet("L_AUX", 2)).toBe("AUX_5V")
    expect(pinNet("U_DRIVER", 18)).toBe("LOGIC_5V")
    expect(pinNet("U_DRIVER", 21)).toBe("GND")
    expect(pinNet("U_CTRL_LDO", 1)).toBe("LOGIC_5V")
    expect(pinNet("U_CTRL_LDO", 3)).toBe("LOGIC_5V")
    expect(pinNet("U_CTRL_LDO", 5)).toBe("CTRL_3V3")
    for (const pin of [1, 10, 22, 33, 42, 43, 44, 48, 49])
      expect(pinNet("U_MCU", pin)).toBe("CTRL_3V3")
    for (const pin of [23, 45, 50]) expect(pinNet("U_MCU", pin)).toBe("RP_CORE_1V1")
    expect(directCapacitance("RP_CORE_1V1")).toBeGreaterThanOrEqual(1e-6)
    expect(pinNet("U_MCU", 19)).toBe("GND") // TESTEN must not float.
    expect(pinNet("U_MCU", 57)).toBe("GND")
    expect(pinNet("U_MCU", 5)).toBe("DRIVER_FAULT")
    expect(pinNet("U_MCU", 6)).toBe("PD_FAULT_SENSE")
    expect(pinNet("R_SCL", 1)).toBe("CTRL_3V3")
    expect(pinNet("R_SDA", 1)).toBe("CTRL_3V3")
    expect(pinNet("U_MCU", 3)).toBe("I2C_SCL")
    expect(pinNet("U_MCU", 2)).toBe("I2C_SDA")
    // ADC conversion factors must describe the installed sense network.
    for (const [top, bottom, rail, sense, pin, topOhms, bottomOhms] of [
      ["R_V_ADC_TOP", "R_V_ADC_BOTTOM", "TEC_POS", "OUTPUT_VOLTAGE_ADC", 39, 100_000, 13_000],
      ["R_PD_ADC_TOP", "R_PD_ADC_BOTTOM", "VBUS_QUALIFIED", "INPUT_VOLTAGE_ADC", 40, 150_000, 22_000],
    ] as const) {
      expect(resistance(top)).toBe(topOhms)
      expect(resistance(bottom)).toBe(bottomOhms)
      expect(pinNet(top, 1)).toBe(rail)
      expect(pinNet(top, 2)).toBe(sense)
      expect(pinNet(bottom, 1)).toBe(sense)
      expect(pinNet(bottom, 2)).toBe("GND")
      expect(pinNet("U_MCU", pin)).toBe(sense)
    }
    expect(pinNet("R_I_ADC", 1)).toBe("DRIVER_CURRENT_MONITOR")
    expect(pinNet("R_I_ADC", 2)).toBe("OUTPUT_CURRENT_ADC")
    expect(pinNet("U_MCU", 38)).toBe("OUTPUT_CURRENT_ADC")
  })

  test("TEC voltage divider keeps OUTPUT_VOLTAGE_ADC within 3.3 V at maximum converter OVP", () => {
    // TPS55289 §6.5 specifies a 24.5 V maximum trip point. RP2040 §2.9.5
    // limits the analog input to IOVDD, which is 3.3 V on this board.
    const topOhms = resistance("R_V_ADC_TOP") * 0.99
    const bottomOhms = resistance("R_V_ADC_BOTTOM") * 1.01
    // Opposite corners of the 1% resistor tolerances maximize the ADC voltage.
    expect(24.5 * bottomOhms / (topOhms + bottomOhms)).toBeLessThanOrEqual(3.3)
  })

  test("programming USB powers logic through a reverse-blocking mux and exposes real recovery pads", () => {
    expect(component("U_MCU").manufacturer_part_number).toBe("RP2040")
    expect(component("U_LOGIC_MUX").manufacturer_part_number).toBe("TPS2116DRLR")
    expect(component("U_PROGRAM_OVP").manufacturer_part_number).toBe("TPS259474ARPWR")
    expect(pinNet("U_PROGRAM_OVP", 5)).toBe("PROGRAM_VBUS_RAW")
    expect(pinNet("U_PROGRAM_OVP", 6)).toBe("PROGRAM_VBUS")
    const ovloTop = resistance("R_PROGRAM_OVLO_TOP"), ovloBottom = resistance("R_PROGRAM_OVLO_BOTTOM")
    expect(1.183 * (1 + 0.99 * ovloTop / (1.01 * ovloBottom))).toBeGreaterThan(5.25)
    expect(1.223 * (1 + 1.01 * ovloTop / (0.99 * ovloBottom))).toBeLessThan(6)
    expect(directCapacitance("PROGRAM_VBUS")).toBeGreaterThan(0)
    expect(directCapacitance("PROGRAM_VBUS") * 1.2).toBeLessThanOrEqual(10e-6)
    for (const [name, net, pin] of [
      ["R_PROGRAM_CC1", "PROGRAM_CC1", 1], ["R_PROGRAM_CC2", "PROGRAM_CC2", 14],
    ] as const) {
      expect(resistance(name)).toBe(5_100)
      expect(pinNet(name, 1)).toBe(net)
      expect(pinNet(name, 2)).toBe("GND")
      expect(pinNet("J_PROGRAM", pin)).toBe(net)
    }
    for (const pin of [3, 7, 10, 15]) expect(pinNet("J_PROGRAM", pin)).toBe("PROGRAM_VBUS_RAW")
    for (const [connectorPins, mcuPin, esdPins, net, series, mcuNet] of [
      [[4, 13], 47, [3, 4], "PROGRAM_USB_DP", "R_USB_DP", "RP_USB_DP"],
      [[5, 12], 46, [1, 6], "PROGRAM_USB_DM", "R_USB_DM", "RP_USB_DM"],
    ] as const) {
      for (const pin of connectorPins) expect(pinNet("J_PROGRAM", pin)).toBe(net)
      for (const pin of esdPins) expect(pinNet("U_PROGRAM_ESD", pin)).toBe(net)
      expect(resistance(series)).toBe(27)
      expect([pinNet(series, 1), pinNet(series, 2)].sort()).toEqual([net, mcuNet].sort())
      expect(pinNet("U_MCU", mcuPin)).toBe(mcuNet)
    }
    for (const pin of [6, 11]) expect(pinNet("J_PROGRAM", pin)).toBeUndefined()
    for (const [pin, net] of [[1, "GND"], [2, "LOGIC_5V"], [3, "AUX_5V"],
      [4, "GND"], [5, "GND"], [6, "PROGRAM_VBUS"], [7, "LOGIC_5V"]] as const)
      expect(pinNet("U_LOGIC_MUX", pin)).toBe(net)
    // This ESD clamp must not steer self-powered ROM D+ into an unplugged PC VBUS.
    expect(pinNet("U_PROGRAM_ESD", 5)).toBe("LOGIC_5V")
    expect(pinNet("U_PROGRAM_ESD", 2)).toBe("GND")
    expect(pinNet("U_MCU", 41)).toBe("PROGRAM_VBUS_SENSE")
    expect(pinNet("R_PROGRAM_SENSE_TOP", 1)).toBe("PROGRAM_VBUS")
    expect(pinNet("R_PROGRAM_SENSE_TOP", 2)).toBe("PROGRAM_VBUS_SENSE")
    expect(resistance("R_PROGRAM_SENSE_TOP")).toBe(15_000)
    expect(resistance("R_PROGRAM_SENSE_BOTTOM")).toBe(20_000)
    expect(pinNet("U_MCU", 24)).toBe("SWCLK")
    expect(pinNet("U_MCU", 25)).toBe("SWDIO")
    expect(pinNet("U_MCU", 26)).toBe("MCU_RUN")
    expect(pinNet("R_RUN", 1)).toBe("CTRL_3V3")
    expect(pinNet("R_RUN", 2)).toBe("MCU_RUN")
    expect(resistance("R_RUN")).toBe(10_000)
    expect(pinNet("C_MCU_RUN", 1)).toBe("MCU_RUN")
    expect(pinNet("C_MCU_RUN", 2)).toBe("GND")

    // ROM USB recovery needs a real 12 MHz clock and a bootable external flash.
    expect(component("Y_MCU").manufacturer_part_number).toBe("ABM8-272-T3")
    expect(pinNet("U_MCU", 20)).toBe("XIN")
    expect(pinNet("U_MCU", 21)).toBe("XOUT")
    expect(pinNet("Y_MCU", 1)).toBe("XIN")
    expect(pinNet("Y_MCU", 3)).toBe("XOUT_CRYSTAL")
    for (const pin of [2, 4]) expect(pinNet("Y_MCU", pin)).toBe("GND")
    expect(resistance("R_XOUT")).toBe(1_000)
    expect(pinNet("R_XOUT", 1)).toBe("XOUT")
    expect(pinNet("R_XOUT", 2)).toBe("XOUT_CRYSTAL")
    for (const [name, rail] of [["C_XIN", "XIN"], ["C_XOUT", "XOUT_CRYSTAL"]]) {
      expect(capacitance(name!)).toBeCloseTo(15e-12, 15)
      expect(pinNet(name!, 1)).toBe(rail)
      expect(pinNet(name!, 2)).toBe("GND")
    }
    expect(component("U_FLASH").manufacturer_part_number).toBe("W25Q128JVSIQ")
    for (const [flashPin, mcuPin, rail] of [
      [1, 56, "QSPI_SS"], [2, 55, "QSPI_SD1"], [3, 54, "QSPI_SD2"],
      [5, 53, "QSPI_SD0"], [6, 52, "QSPI_SCLK"], [7, 51, "QSPI_SD3"],
    ] as const) {
      expect(pinNet("U_FLASH", flashPin)).toBe(rail)
      expect(pinNet("U_MCU", mcuPin)).toBe(rail)
    }
    expect(pinNet("U_FLASH", 8)).toBe("CTRL_3V3")
    expect(pinNet("U_FLASH", 4)).toBe("GND")
    expect(resistance("R_FLASH_CS")).toBe(10_000)
    expect(pinNet("R_FLASH_CS", 1)).toBe("CTRL_3V3")
    expect(pinNet("R_FLASH_CS", 2)).toBe("QSPI_SS")
    expect(resistance("R_BOOTSEL")).toBe(1_000)
    expect(pinNet("R_BOOTSEL", 1)).toBe("BOOTSEL_PAD")
    expect(pinNet("R_BOOTSEL", 2)).toBe("QSPI_SS")
    // Holding BOOTSEL to GND must override the CS pull-up during reset.
    expect(3.3 * resistance("R_BOOTSEL") / (resistance("R_BOOTSEL") + resistance("R_FLASH_CS"))).toBeLessThan(0.8)
    for (const [name, rail, farads] of [
      ...[1, 10, 22, 33, 42, 49].map(pin => [`C_IOVDD${pin}`, "CTRL_3V3", 100e-9] as const),
      ["C_ADC_AVDD", "CTRL_3V3", 100e-9], ["C_USB_VDD", "CTRL_3V3", 100e-9],
      ["C_DVDD23", "RP_CORE_1V1", 100e-9], ["C_DVDD50", "RP_CORE_1V1", 100e-9],
      ["C_VREG_IN", "CTRL_3V3", 1e-6], ["C_VREG_OUT", "RP_CORE_1V1", 1e-6],
    ] as const) {
      expect(capacitance(name)).toBeCloseTo(farads, 12)
      expect(pinNet(name, 1)).toBe(rail)
      expect(pinNet(name, 2)).toBe("GND")
    }

    const probes = {
      TP_SWDIO: "SWDIO", TP_SWCLK: "SWCLK", TP_BOOTSEL: "BOOTSEL_PAD", TP_RUN: "MCU_RUN",
      TP_3V3: "CTRL_3V3", TP_GND: "GND",
      TP_5V: "LOGIC_5V",
      TP_SCL: "I2C_SCL", TP_SDA: "I2C_SDA",
    }
    for (const [name, net] of Object.entries(probes)) {
      const source = component(name)
      expect(source.ftype).toBe("simple_test_point")
      const placed = generalPd.circuit.db.pcb_component.list().find(part => part.source_component_id === source.source_component_id)!
      expect(placed.do_not_place).toBe(true)
      const pads = generalPd.circuit.db.pcb_smtpad.list().filter(pad => pad.pcb_component_id === placed.pcb_component_id)
      expect(pads).toHaveLength(1)
      expect(pads[0]!.shape).toBe("circle")
      expect("radius" in pads[0]! && pads[0]!.radius).toBe(0.75)
      expect(pads[0]!.is_covered_with_solder_mask).toBe(false)
      expect(pinNet(name, 1)).toBe(net)
      const physicalPort = generalPd.circuit.db.pcb_port.list().find(port => port.pcb_port_id === pads[0]!.pcb_port_id)!
      const sourcePort = generalPd.circuit.db.source_port.list().find(port => port.source_port_id === physicalPort.source_port_id)!
      expect(sourcePort.source_component_id).toBe(source.source_component_id)
      expect(sourcePort.pin_number).toBe(1)
    }
    for (const [name, anode, cathode, drive, mcuPin] of [
      ["POWER", 1, 2, "CTRL_3V3", undefined],
      ["RUN", 2, 1, "LED_RUN_DRIVE", 8],
      ["FAULT", 1, 2, "LED_FAULT_DRIVE", 9],
    ] as const) {
      expect(pinNet(`LED_${name}`, anode)).toBe(`LED_${name}_ANODE`)
      expect(pinNet(`LED_${name}`, cathode)).toBe("GND")
      expect(pinNet(`R_LED_${name}`, 1)).toBe(drive)
      expect(pinNet(`R_LED_${name}`, 2)).toBe(`LED_${name}_ANODE`)
      expect(resistance(`R_LED_${name}`)).toBeGreaterThanOrEqual(1_000)
      if (mcuPin) expect(pinNet("U_MCU", mcuPin)).toBe(drive)
    }
  })
})
