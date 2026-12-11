import { AO, FAN, LDO, LMR, NOT, REF_CMP, DUMP_FET } from "./parts"
import { buckInductor } from "./footprints"
import { Sheet, c, d, ic, passive, r, section, tp } from "./schematic"

const BUS = "VBUS_QUAL"
const VDD = "LOGIC_3V3"
const AUX = "AUX_5V"
const GND = "GND"

function buck(name: "AUX" | "FAN", input: string, output: string) {
  const isAux = name === "AUX"
  const sw = `${name}_SW`
  const fb = `${name}_FB`
  const boot = `${name}_BOOT`
  const vcc = `${name}_VCC`
  return section(isAux ? "Attach supply · 5 V class" : "Fan and gate bias · 12 V",
    [
      ic(`U_${name}`, LMR, GND, input, input, isAux ? null : "FAN_PG", fb, vcc, boot, sw, GND),
      passive("inductor", `L_${name}`, "33uH", sw, output, "C83467", buckInductor),
      c(`${name}_VIN`, "10uF", input, GND, "C92856", "1210"),
      c(`${name}_BOOT`, "100nF", boot, sw),
      c(`${name}_VCC`, "1uF", vcc, GND, "C106858"),
    ],
    [
      c(`${name}_OUT_1`, "22uF", output, GND, "C21397", "1210"),
      c(`${name}_OUT_2`, "22uF", output, GND, "C21397", "1210"),
      r(`${name}_FB_TOP`, isAux ? "40.2k" : "110k", output, fb, isAux ? "C137723" : "C25805"),
      r(`${name}_FB_BOT`, "10k", fb, GND, "C25804"),
    ])
}

export function Supplies() {
  const logic = section("Local 3.3 V supply and pre-regulation budget",
    [
      ic("U_3V3", LDO, AUX, GND, AUX, null, VDD),
      c("3V3_IN", "1uF", AUX, GND, "C106858"),
      c("3V3_OUT", "1uF", VDD, GND, "C106858"),
      { ...tp("AUX", AUX), schY: -8.42 },
    ])

  const fan = section("Four-wire fan · open drain PWM and isolated tach",
    [
      ic("J_FAN", FAN, GND, "FAN_12V", "FAN_TACH_RAW", "FAN_PWM_RAW"),
      passive("fuse", "F_FAN", "0.5A", "BIAS_12V", "FAN_12V", "C151168", "1812"),
      ic("Q_FAN_PWM", AO, "FAN_PWM", GND, "FAN_PWM_RAW"),
      r("FAN_PWM_PD", "10k", "FAN_PWM", GND, "C25804"),
      d("FAN_PWM_TVS", GND, "FAN_PWM_RAW", "C5365398", "sod323"),
    ],
    [
      r("FAN_PG", "10k", VDD, "FAN_PG", "C25804"),
      r("FAN_TACH_PU", "4.7k", VDD, "FAN_TACH_RAW", "C23162"),
      r("FAN_TACH_IN", "10k", "FAN_TACH_RAW", "FAN_TACH_FILT", "C25804"),
      c("FAN_TACH", "1nF", "FAN_TACH_FILT", GND, "C1523", "0402"),
      d("FAN_TACH_CLAMP", GND, "FAN_TACH_FILT", "C5365398", "sod323"),
      ic("U_FAN_TACH", NOT, null, "FAN_TACH_FILT", GND, "FAN_TACH_SINK", VDD),
    ],
    [
      ic("Q_FAN_TACH", AO, "FAN_TACH_SINK", GND, "FAN_TACH_N"),
      r("FAN_TACH_OFF", "100k", "FAN_TACH_SINK", GND, "C25803"),
      c("FAN_TACH_U", "100nF", VDD),
    ])

  const dump = section("Bus-powered regeneration dump · 23 V rising",
    [
      ic("U_DUMP", REF_CMP, "DUMP_GATE", GND, "DUMP_SENSE", "DUMP_REF", "DUMP_REF", "DUMP_5V"),
      r("DUMP_BIAS", "4.7k", BUS, "DUMP_5V", "C23162"),
      d("DUMP_BIAS", GND, "DUMP_5V", "C5365398", "sod323"),
      c("DUMP_BIAS", "100nF", "DUMP_5V"),
      ic("Q_DUMP", DUMP_FET, "DUMP_GATE", GND, "DUMP_DRAIN"),
    ],
    [
      r("DUMP_TOP", "174k", BUS, "DUMP_SENSE", "C482778"),
      r("DUMP_BOT", "10k", "DUMP_SENSE", GND, "C25804"),
      r("DUMP_HYST", "1M", "DUMP_GATE", "DUMP_SENSE", "C22935"),
      r("DUMP_OFF", "100k", "DUMP_GATE", GND, "C25803"),
    ],
    [
      ...[1, 2].flatMap(i => [
        r(`DUMP_${i}A`, "150", BUS, `DUMP_R${i}`, "C346535", "2512"),
        r(`DUMP_${i}B`, "150", `DUMP_R${i}`, "DUMP_DRAIN", "C346535", "2512"),
      ]),
    ])

  const ov = section("Independent protected-bus comparator · 25.1 V",
    [
      ic("U_BUS_OV", REF_CMP, "BUS_OV_OK", GND, "BUS_OV_REF", "BUS_OV_SENSE", "BUS_OV_REF", VDD),
      r("BUS_OV_TOP", "182k", BUS, "BUS_OV_MID", "C22894"),
      r("BUS_OV_TRIM", "10k", "BUS_OV_MID", "BUS_OV_SENSE", "C25804"),
      r("BUS_OV_BOT", "10k", "BUS_OV_SENSE", GND, "C25804"),
      c("BUS_OV", "100nF", VDD),
      tp("BUS_OV", "BUS_OV_SENSE"),
    ])

  return <>
    <Sheet name="SUPPLIES" title="Aux and fan bias supplies" index={3}
      sections={[buck("AUX", "VBUS_ATTACH", AUX), logic, buck("FAN", BUS, "BIAS_12V")]} />
    <Sheet name="FAN_REGEN" title="Fan interface · Regeneration and bus OVP" index={4} sections={[fan, dump, ov]} />
  </>
}
