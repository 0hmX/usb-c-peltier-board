import { beforeAll, describe, expect, test } from "bun:test"
import { computeGapBetweenCopper } from "@tscircuit/circuit-json-util"
import { FIXTURE_RENDER_TIMEOUT, placedComponents } from "./fixtures"

import { generalPd, loadGeneralPd } from "./helpers/general-pd-fixture"
import { component } from "./helpers/component"
import { physicalPin } from "./helpers/physical-pin"
import { pinNet } from "./helpers/pin-net"
import { directCapacitance } from "./helpers/direct-capacitance"

beforeAll(loadGeneralPd, FIXTURE_RENDER_TIMEOUT)

describe("general USB-C PD Peltier driver", () => {
  test("every placed part is sourced, with an error-free and separated placement", () => {
    const parts = generalPd.circuit.db.source_component.list()
    const purchased = parts.filter(part => !(part.ftype === "simple_test_point" &&
      "footprint_variant" in part && part.footprint_variant === "pad"))
    expect(purchased.filter(part => !part.manufacturer_part_number ||
      !part.supplier_part_numbers?.jlcpcb?.some(number => /^C\d+$/.test(number))).map(part => part.name)).toEqual([])
    expect(generalPd.circuit.getCircuitJson().filter(item => item.type.endsWith("_error")).map(item =>
      "message" in item ? item.message : item.type)).toEqual([])

    const board = generalPd.circuit.db.pcb_board.list()[0]!
    if (!board.width || !board.height) throw new Error("Missing rectangular board dimensions")
    const width = board.width, height = board.height
    expect([width, height]).toEqual([73.4, 75.4])
    expect(board.center.x - width / 2).toBe(-40) // Both USB shells follow the left edge.
    // Copper-only DNP test pads need board area and probe access too.
    const placed = placedComponents(generalPd.circuit)
    const nameOf = (id: string) => parts.find(part => part.source_component_id === id)?.name ?? id
    expect(placed.filter(part => part.layer === "bottom").map(part => nameOf(part.source_component_id)).sort())
      .toEqual([
        "C_PD_3V3_HF2", "C_PD_EFUSE_SLEW", "C_PD_HPI_SWITCH", "C_PD_SURGE_IN", "C_PROGRAM_RAW", "C_THERM_GATE", "D_FUSED_TVS",
        "D_PROGRAM_OVP_EN", "D_PROGRAM_TVS", "D_VBUS_TVS", "F_FAN", "Q_INTERLOCK_KILL", "Q_LOOP_OK", "Q_MCU_RELEASE",
        "Q_THERM_SERIES", "R_EFUSE_FLT_PULLUP", "R_EN_REF_BOTTOM", "R_EN_REF_TOP", "R_INTERLOCK_BIAS", "R_INTERLOCK_KILL_OFF", "R_INTERLOCK_RECEIVE", "R_PD_ILIM",
        "R_PD_ISNK_COARSE_BOTTOM", "R_PD_ISNK_COARSE_TOP", "R_PD_OVP_HIGH", "R_PD_OVP_LOW",
        "R_PD_VBUS_MIN_BOTTOM", "R_PD_VBUS_MIN_TOP", "R_PROGRAM_ILIM", "R_PROGRAM_OVLO_BOTTOM", "R_PROGRAM_OVLO_TOP",
        "R_PROGRAM_OVP_EN", "R_THERM_GATE_FILTER", "R_THERM_GATE_OFF", "U_PD_EFUSE", "U_PD_HPI_SWITCH", "U_PROGRAM_OVP",
      ])
    const outOfBounds = placed.filter(part =>
      Math.abs(part.center.x - board.center.x) + part.width / 2 > width / 2 + 0.01 ||
      Math.abs(part.center.y - board.center.y) + part.height / 2 > height / 2 + 0.01)
    expect(outOfBounds.map(part => nameOf(part.source_component_id))).toEqual([])
    const pads = [...generalPd.circuit.db.pcb_smtpad.list(), ...generalPd.circuit.db.pcb_plated_hole.list()]
    const overlaps: string[] = []
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!, b = placed[j]!
        const clearance = a.do_not_place || b.do_not_place
          ? board.min_pad_edge_to_pad_edge_clearance ?? 0.1 : -0.01
        if (a.layer === b.layer &&
          Math.abs(a.center.x - b.center.x) < (a.width + b.width) / 2 + clearance &&
          Math.abs(a.center.y - b.center.y) < (a.height + b.height) / 2 + clearance) {
          if (a.do_not_place || b.do_not_place) {
            // Round probe pads can clear a pad corner while their square bounds do not.
            const aPads = pads.filter(pad => pad.pcb_component_id === a.pcb_component_id)
            const bPads = pads.filter(pad => pad.pcb_component_id === b.pcb_component_id)
            if (aPads.length && bPads.length && aPads.every(pad =>
              bPads.every(other => computeGapBetweenCopper(pad, other) >= clearance))) continue
          }
          overlaps.push(`${nameOf(a.source_component_id)} / ${nameOf(b.source_component_id)}`)
        }
      }
    }
    expect(overlaps).toEqual([])
  })

  test("output connectors have accessible mating faces and no parts within their bodies", () => {
    const board = generalPd.circuit.db.pcb_board.list()[0]!
    const courtyards = generalPd.circuit.db.pcb_courtyard_outline.list()
    for (const name of ["J_TEC", "J_HOT_SENSOR", "J_COLD_SENSOR", "J_FAN"]) {
      const placed = generalPd.circuit.db.pcb_component.list().find(part => part.source_component_id === component(name).source_component_id)!
      const outline = courtyards.find(court => court.pcb_component_id === placed.pcb_component_id)!.outline
      const left = Math.min(...outline.map(p => p.x)), right = Math.max(...outline.map(p => p.x))
      const bottom = Math.min(...outline.map(p => p.y)), top = Math.max(...outline.map(p => p.y))
      const gap = name === "J_FAN" ? bottom - (board.center.y - board.height! / 2)
        : board.center.x + board.width! / 2 - right
      expect(gap).toBeGreaterThanOrEqual(0)
      if (name === "J_TEC") {
        expect(gap).toBeGreaterThanOrEqual(2)
        expect(top).toBeLessThanOrEqual(board.center.y + board.height! / 2 - 2)
        expect(component(name).supplier_part_numbers?.jlcpcb).toEqual(["C108769"])
      }
      // Imported component bounds cover copper, so also check the connector's body envelope.
      expect(placedComponents(generalPd.circuit).filter(other => other.layer === placed.layer &&
        other.pcb_component_id !== placed.pcb_component_id &&
        other.center.x + other.width / 2 > left && other.center.x - other.width / 2 < right &&
        other.center.y + other.height / 2 > bottom && other.center.y - other.height / 2 < top)
        .map(other => other.source_component_id)).toEqual([])
    }
  })

  test("both USB4085 footprints retain the manufacturer's two rows of through-hole contacts", () => {
    // GCT drawing, sheet 2: 0.85 mm contact pitch, 1.35 mm rows, 0.40/0.65 mm drill/land.
    for (const name of ["J_USB", "J_PROGRAM"]) {
      expect(component(name).manufacturer_part_number).toBe("USB4085-GF-A")
      const rows = [[2, 3, 1, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14, 15, 16]]
      for (const row of rows) for (const [index, pin] of row.entries()) {
        const port = physicalPin(name, pin)
        const hole = generalPd.circuit.db.pcb_plated_hole.list().find(hole => hole.pcb_port_id === port.pcb_port_id)!
        expect(hole.shape).toBe("pill")
        if (hole.shape !== "pill") throw new Error("Missing USB through-hole contact")
        expect(hole.hole_width).toBeCloseTo(0.4, 3)
        expect(hole.hole_height).toBeCloseTo(0.4, 3)
        expect(hole.outer_width).toBeCloseTo(0.65, 3)
        expect(hole.outer_height).toBeCloseTo(0.65, 3)
        expect(port.x).toBeCloseTo(physicalPin(name, row[0]!).x, 3)
        if (index) expect(physicalPin(name, row[index - 1]!).y - port.y).toBeCloseTo(0.85, 1)
      }
      expect(physicalPin(name, 2).x - physicalPin(name, 9).x).toBeCloseTo(1.35, 3)
    }
  })

  test("PD qualification gates the input to the load converter", () => {
    // Count the complete directly exposed capacitor bank, rather than one
    // designator: USB-C legacy attachment allows at most 10uF on raw VBUS.
    const rawCapacitanceF = directCapacitance("PD_SURGE_IN") + directCapacitance("VBUS_RAW")
    expect(rawCapacitanceF).toBeGreaterThan(0)
    expect(rawCapacitanceF * 1.2).toBeLessThanOrEqual(10e-6)
    expect(component("J_USB").manufacturer_part_number).toBe("USB4085-GF-A")
    for (const pin of [2, 23]) expect(pinNet("U_PD", pin)).toBe("PD_3V3")
    expect(pinNet("U_PD", 6)).toBe("GND")
    expect(pinNet("U_PD", 18)).toBe("VBUS_FUSED")
    expect(pinNet("U_PD", 12)).toBe("PD_HPI_SDA")
    expect(pinNet("U_PD", 13)).toBe("PD_HPI_SCL")
    expect(Array.from({ length: 8 }, (_, pin) => pinNet("U_PD_HPI_SWITCH", pin + 1)))
      .toEqual(["PD_HPI_SDA", "I2C_SDA", "PD_3V3", "GND", "PD_HPI_SCL", "I2C_SCL", "PD_3V3", "LOGIC_5V"])
    expect(pinNet("C_PD_HPI_SWITCH", 1)).toBe("LOGIC_5V")
    for (const pin of [16, 17]) expect(pinNet("U_PD", pin)).toBeUndefined()
    expect(pinNet("J_USB", 1)).toBe("CC1")
    expect(pinNet("J_USB", 14)).toBe("CC2")
    for (const pin of [3, 7, 10, 15]) expect(pinNet("J_USB", pin)).toBe("VBUS_RAW")
    for (const name of ["Q_INPUT", "Q_REVERSE"]) {
      for (const pin of [1, 2, 3]) expect(pinNet(name, pin)).toBe("PFET_SOURCE")
      expect(pinNet(name, 4)).toBe("PD_GATE")
    }
    for (const pin of [5, 6, 7, 8]) {
      expect(pinNet("Q_INPUT", pin)).toBe("VBUS_FUSED")
      expect(pinNet("Q_REVERSE", pin)).toBe("VBUS_QUALIFIED")
    }
    expect(pinNet("U_DRIVER", 7)).toBe("VBUS_QUALIFIED")
    expect(pinNet("R_DC_SENSE", 1)).toBe("VBUS_QUALIFIED")
    expect(pinNet("R_DC_SENSE", 2)).toBe("PD_VDC_OUT")
    expect(pinNet("U_PD", 11)).toBe("PD_VDC_OUT")
    expect(pinNet("J_TEC", 1)).toBe("TEC_POS")
    expect(pinNet("J_TEC", 2)).toBe("GND")
  })
})

describe("USB-C charger compatibility", () => {
  test("U_PD straps accept 15 V and 20 V chargers offering 3 A", () => {
    expect([
      pinNet("U_PD", 1), pinNet("U_PD", 2), pinNet("U_PD", 5), pinNet("U_PD", 6),
    ]).toEqual(["PD_VBUS_MIN", "PD_3V3", "PD_ISNK_COARSE", "GND"])
    for (const [strap, net] of [["VBUS_MIN", "PD_VBUS_MIN"], ["ISNK_COARSE", "PD_ISNK_COARSE"]]) {
      // CYPD3177 datasheet tables 2 and 3: 5.1k/5.1k sets 15 V or 3 A.
      for (const [side, rail] of [["TOP", "PD_3V3"], ["BOTTOM", "GND"]]) {
        const name = `R_PD_${strap}_${side}`
        expect(component(name)).toMatchObject({ resistance: 5100 })
        expect([pinNet(name, 1), pinNet(name, 2)].sort()).toEqual([net, rail].sort())
      }
    }
  })

  test("converter EN releases with voltage margin at the low end of a 15 V contract", () => {
    const top = component("R_DRIVER_EN_TOP")
    const bottom = component("R_DRIVER_EN_BOTTOM")
    if (top.ftype !== "simple_resistor" || bottom.ftype !== "simple_resistor") {
      throw new Error("Missing converter enable divider")
    }
    // Allow at least 0.5 V of path drop at 15 V −5%. The independent
    // divider must also hold the converter off on a 9 V supply.
    const ratio = top.resistance / bottom.resistance
    expect(1.26 * (1 + ratio * 1.01 / 0.99)).toBeLessThan(13.75)
    expect(1.20 * (1 + ratio * 0.99 / 1.01)).toBeGreaterThan(9.45)
  })
})
