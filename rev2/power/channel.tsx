import { AND, AO, CMP, FF, INA226, INA241, LM, MONO, NFET, NOT, OR, TEC, XOR, nfet } from "./parts"
import { Sheet, c, d, ic, passive, r, section, tp } from "./schematic"
import { powerInductor } from "./footprints"

const VDD = "LOGIC_3V3"
const BUS = "VBUS_QUAL"
const GND = "GND"

export function Channel({ number }: { number: 1 | 2 }) {
  const prefix = `CH${number}`
  const n = (name: string) => `${prefix}_${name}`
  const swA = n("SWA")
  const swB = n("SWB")
  const filtered = n("FILT_A")
  const a = n("TEC_A")
  const b = n("TEC_B")
  const senseA = n("KELVIN_P")
  const senseB = n("KELVIN_N")
  const firstSheet = 8 + 4 * (number - 1)
  // A1 = GND; A0 = GND / VS / SDA / SCL for 0x40 / 0x41 / 0x42 / 0x43.
  const addresses = number === 1 ? [GND, VDD] : ["LOCAL_SDA", "LOCAL_SCL"]

  function leg(side: "A" | "B", sw: string, output: string) {
    return section(`Half bridge ${side}`,
      [
        ic(`U_DRV_${side}`, LM, "BIAS_12V", n(`HB${side}`), n(`HO${side}`), sw, null,
          n(`DT${side}`), n(`EN_${side}`), n(`IN_${side}`), GND, n(`LO${side}`)),
        ic(`Q_HI_${side}`, NFET, ...nfet(sw, n(`GH${side}`), BUS)),
        ic(`Q_LO_${side}`, NFET, ...nfet(GND, n(`GL${side}`), sw)),
        passive("inductor", `L_${side}`, "22uH", sw, output, "C2041465", powerInductor),
      ],
      [
        c(`BOOT_${side}`, "470nF", n(`HB${side}`), sw, "C1623"),
        r(`GH_${side}`, "4.7", n(`HO${side}`), n(`GH${side}`), "C23164"),
        r(`GL_${side}`, "4.7", n(`LO${side}`), n(`GL${side}`), "C23164"),
        c(`BRIDGE_${side}`, "10uF", BUS, GND, "C92856", "1210"),
      ],
      [
        c(`DRV_${side}`, "1uF", "BIAS_12V", GND, "C28323", "0805"),
        r(`GH_OFF_${side}`, "100k", n(`GH${side}`), sw, "C25803"),
        r(`GL_OFF_${side}`, "100k", n(`GL${side}`), GND, "C25803"),
        r(`DT_${side}`, "10k", n(`DT${side}`), GND, "C25804"),
      ])
  }

  // The main shunt lands and their sense takeoffs share copper at each pad.
  // Zero-ohm names preserve the Kelvin nets in the schematic and PCB netlist.
  const output = section("Floating output and attenuation",
    [
      r("SHUNT", "0.01", filtered, a, "C192580", "2512"),
      r("KELVIN_P", "0", filtered, senseA, "C21189"),
      r("KELVIN_N", "0", a, senseB, "C21189"),
      ic("J_TEC", TEC, a, b),
    ],
    [
      ...[1, 2, 3, 4, 5, 6].map(i => c(`DIFF${i}`, "22uF", filtered, b, "C21397", "1210")),
    ],
    [
      r("DAMP", "0.68", filtered, n("DAMP"), "C2073391", "2512"),
      c("DAMP", "22uF", n("DAMP"), b, "C21397", "1210"),
      d("A_LOW", GND, a, "C35490", "smb"),
      d("A_HIGH", a, BUS, "C35490", "smb"),
      d("B_LOW", GND, b, "C35490", "smb"),
      d("B_HIGH", b, BUS, "C35490", "smb"),
    ])

  const monitors = section("Signed current and both terminal voltages",
    [
      ic("U_MON_A", INA226, GND, addresses[0], null, "LOCAL_SDA", "LOCAL_SCL", VDD, GND, a, senseB, senseA),
      ic("U_MON_B", INA226, GND, addresses[1], null, "LOCAL_SDA", "LOCAL_SCL", VDD, GND, b, GND, GND),
      c("MON_A", "100nF", VDD),
      c("MON_B", "100nF", VDD),
    ])

  const short = section("Bipolar fast overcurrent ±8 A nominal",
    [
      ic("U_SENSE", INA241, senseB, GND, GND, GND, n("ISENSE"), "AUX_5V", "AUX_5V", senseA),
      ic("U_WINDOW", CMP, n("I_LOW_OK"), n("I_LO"), n("ISENSE"), GND,
        n("I_HI"), n("ISENSE"), n("I_HIGH_OK"), "AUX_5V"),
      ic("U_SHORT_OK", AND, n("I_LOW_OK"), n("I_HIGH_OK"), GND, n("I_OK"), VDD),
      c("I_SENSE", "100nF", "AUX_5V"),
      c("I_WINDOW", "100nF", "AUX_5V"),
    ],
    [
      { ...r("I_DIV_TOP", "9.1k", "AUX_5V", n("I_HI"), "C23260"), schX: -6.069 },
      r("I_DIV_MID", "33k", n("I_HI"), n("I_LO"), "C4216"),
      r("I_DIV_BOT", "9.1k", n("I_LO"), GND, "C23260"),
      c("I_LO", "100nF", n("I_LO")),
      c("I_HI", "100nF", n("I_HI")),
      c("I_OK", "100nF", VDD),
    ])

  const pwm = section("Edge watchdog and disabled-only polarity capture",
    [
      ic("U_PWM_WD", MONO, GND, n("PWM"), "SHARED_OK", GND, n("PWM_EDGE_OK"), n("PWM_CT"), n("PWM_RT"), VDD),
      r("PWM_RT", "12k", VDD, n("PWM_RT"), "C22790"),
      c("PWM_CT", "1nF", n("PWM_RT"), n("PWM_CT"), "C1523", "0402"),
      c("PWM_WD", "100nF", VDD),
      c("PWM_QUAL_U", "100nF", VDD),
      c("PWM_VALID", "100nF", VDD),
    ],
    [
      r("PWM_QUAL", "100k", n("PWM_EDGE_OK"), n("PWM_QUAL_RC"), "C25803"),
      c("PWM_QUAL", "1nF", n("PWM_QUAL_RC"), GND, "C1523", "0402"),
      d("PWM_QUAL", n("PWM_QUAL_RC"), n("PWM_EDGE_OK"), "C438012", "sod323"),
      ic("U_PWM_QUAL", NOT, null, n("PWM_QUAL_RC"), GND, n("PWM_QUAL_N"), VDD),
      ic("U_PWM_VALID", NOT, null, n("PWM_QUAL_N"), GND, n("PWM_QUAL"), VDD),
      ic("U_PWM_OK", AND, n("PWM_EDGE_OK"), n("PWM_QUAL"), GND, n("PWM_OK"), VDD),
    ],
    [
      ic("U_DIR", FF, n("EN"), n("DIR"), null, GND, n("DIR_LATCH"), "SHARED_OK", VDD, VDD),
      ic("U_POL_A", XOR, n("PWM"), n("DIR_LATCH"), GND, n("IN_A"), VDD),
      ic("U_POL_B", NOT, null, n("IN_A"), GND, n("IN_B"), VDD),
      c("DIR", "100nF", VDD),
      c("POL_A", "100nF", VDD),
      c("POL_B", "100nF", VDD),
      c("PWM_OK", "100nF", VDD),
    ])

  const latch = section("Asynchronous latch and local driver clamps",
    [
      ic("U_FAST_OK", AND, "SHARED_OK", n("I_OK"), GND, n("FAST_OK"), VDD),
      ic("U_EN_N", NOT, null, n("EN"), GND, n("EN_N"), VDD),
      ic("U_PWM_OR_OFF", OR, n("PWM_OK"), n("EN_N"), GND, n("PWM_OR_OFF"), VDD),
      ic("U_SAFE", AND, n("FAST_OK"), n("PWM_OR_OFF"), GND, n("SAFE"), VDD),
    ],
    [
      ic("U_REARM", AND, n("SAFE"), n("EN_N"), GND, n("REARM"), VDD),
      ic("U_LATCH", FF, n("REARM_CLK"), VDD, n("FAULT"), GND, n("LATCH_OK"), n("SAFE"), VDD, VDD),
      ic("Q_FAULT", AO, n("FAULT"), GND, n("FAULT_N")),
    ],
    [
      r("REARM", "10k", n("REARM"), n("REARM_RC"), "C25804"),
      c("REARM_DELAY", "1nF", n("REARM_RC"), GND, "C1523", "0402"),
      ic("U_REARM_INV", NOT, null, n("REARM_RC"), GND, n("REARM_N"), VDD),
      ic("U_REARM_CLK", NOT, null, n("REARM_N"), GND, n("REARM_CLK"), VDD),
      d("REARM", n("REARM_RC"), n("REARM"), "C2128", "sod323"),
    ],
    [
      ic("U_ARM", AND, n("EN"), n("LATCH_OK"), GND, n("ARM"), VDD),
      ic("U_PERMISSION", AND, n("ARM"), n("PWM_OK"), GND, n("PERMIT"), VDD),
      ic("U_CLAMP", NOT, null, n("PERMIT"), GND, n("CLAMP"), VDD),
      ...["A", "B"].map(leg => ic(`Q_CLAMP_${leg}`, AO, n("CLAMP"), GND, n(`EN_${leg}`))),
    ],
    ...["A", "B"].map(leg => [
      r(`EN_${leg}`, "1k", n("PERMIT"), n(`EN_${leg}`), "C21190"),
      r(`EN_PD_${leg}`, "10k", n(`EN_${leg}`), GND, "C25804"),
      c(`EN_${leg}`, "1nF", n(`EN_${leg}`), GND, "C1523", "0402"),
      tp(`EN_${leg}`, n(`EN_${leg}`)),
    ]),
    ["FAST_OK", "EN_N", "PWM_OR_OFF", "SAFE", "REARM", "LATCH"].map(name => c(name, "100nF", VDD)),
    ["REARM_INV", "REARM_CLK", "ARM", "PERMISSION", "CLAMP"].map(name => c(name, "100nF", VDD)))

  return <>
    <Sheet name={n("BRIDGE")} title={`${prefix} · Synchronous bridge`} index={firstSheet} prefix={prefix}
      sections={[leg("A", swA, filtered), leg("B", swB, b)]} />
    <Sheet name={n("OUTPUT")} title={`${prefix} · Output and telemetry`} index={firstSheet + 1} prefix={prefix}
      sections={[output, monitors]} />
    <Sheet name={n("PWM_SENSE")} title={`${prefix} · PWM and current window`} index={firstSheet + 2} prefix={prefix}
      sections={[pwm, short]} />
    <Sheet name={n("LATCH")} title={`${prefix} · Permission and latch`} index={firstSheet + 3} prefix={prefix}
      sections={[latch]} />
  </>
}
