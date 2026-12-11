import { pad20 } from "./footprints"
import { AND, AO, ESD, I2C, MONO, N7002, NOT, NPN, REF_CMP, SHIFT, TMP } from "./parts"
import { Sheet, c, d, ic, jumper, r, section, tp } from "./schematic"

const GND = "GND"
const VDD = "LOGIC_3V3"
const AUX = "AUX_5V"

// Electrical contract in docs/rev2/architecture.md. Both return contacts land
// directly on the local ground plane.
const linkSignals = [
  "GND_A", "AUX_5V", "PWR_SDA", "PWR_SCL", "GND_B", "LOOP_OUT", "LOOP_BACK", "LINK_PRESENT_N",
  "CH1_EN", "CH1_DIR", "CH1_PWM", "CH1_FAULT_N", "CH2_EN", "CH2_DIR", "CH2_PWM", "CH2_FAULT_N",
  "FAN_PWM", "FAN_TACH_N", "KEEPALIVE", "INTERLOCK_OK_N",
] as const
const LINK = {
  jlc: "C2983877", mpn: "B20B-PADSS-1F(LF)(SN)", footprint: pad20,
  pins: linkSignals.join(" "), left: 10,
}
const clamp = (name: string, a: string, b: string | null) => ic(`D_${name}`, ESD, null, null, a, GND, b)

export function Link() {
  const connector = section("JST PAD link · power and 3.3 V signals",
    [
      ic("J_LINK", LINK, ...linkSignals.map(signal => signal === "GND_A" || signal === "GND_B" ? GND : signal)),
      r("LINK_PRESENT", "1k", "LINK_PRESENT_N", GND, "C21190"),
      clamp("LINK_I2C", "PWR_SDA", "PWR_SCL"),
      clamp("LINK_FAN", "FAN_PWM", "FAN_TACH_N"),
    ],
    [
      clamp("LINK_CH1A", "CH1_EN", "CH1_DIR"), clamp("LINK_CH1B", "CH1_PWM", "CH1_FAULT_N"),
      clamp("LINK_CH2A", "CH2_EN", "CH2_DIR"), clamp("LINK_CH2B", "CH2_PWM", "CH2_FAULT_N"),
      clamp("LINK_AUXCTL", "KEEPALIVE", "INTERLOCK_OK_N"),
      clamp("LINK_PRESENT", "LINK_PRESENT_N", null),
    ],
    [
      ...[1, 2].flatMap(number => ["EN", "DIR", "PWM"].map(signal =>
        r(`CH${number}_${signal}_PD`, "10k", `CH${number}_${signal}`, GND, "C25804"))),
    ])

  const i2c = section("Cable isolation and separate pull-ups · cable pull-ups on Control",
    [
      ic("U_LINK_I2C", I2C, VDD, "LOCAL_SCL", "LINK_SCL_IN", GND, "I2C_READY", "LINK_SDA_IN", "LOCAL_SDA", VDD),
      r("LINK_SDA_SER", "22", "PWR_SDA", "LINK_SDA_IN", "C23345"),
      r("LINK_SCL_SER", "22", "PWR_SCL", "LINK_SCL_IN", "C23345"),
      r("I2C_READY", "10k", VDD, "I2C_READY", "C25804"),
      c("I2C_BUF", "100nF", VDD),
    ],
    [
      ic("U_AP_SHIFT", SHIFT, GND, VDD, "LOCAL_SCL", "LOCAL_SDA", "PD_SDA", "PD_SCL", "PD_SHIFT_EN", "PD_SHIFT_EN"),
      r("LOCAL_SDA_PU", "2.2k", VDD, "LOCAL_SDA", "C4190"),
      r("LOCAL_SCL_PU", "2.2k", VDD, "LOCAL_SCL", "C4190"),
      r("PD_SDA_PU", "4.7k", "PD_5V", "PD_SDA", "C23162"),
      r("PD_SCL_PU", "4.7k", "PD_5V", "PD_SCL", "C23162"),
      r("PD_SHIFT", "200k", "PD_5V", "PD_SHIFT_EN", "C25811"),
    ])

  const loop = section("Current loop · contact path through Control",
    [
      r("LOOP_SEND", "1k", AUX, "LOOP_OUT", "C21190"),
      d("LOOP_OUT", GND, "LOOP_OUT", "C5365398", "sod323"),
      d("LOOP_BACK", GND, "LOOP_BACK", "C5365398", "sod323"),
      r("LOOP_BACK", "820", "LOOP_BACK", "LOOP_LIMITED", "C23253"),
      ic("Q_THERM", AO, "THERM_OK", "LOOP_RX", "LOOP_LIMITED"),
      jumper("THERM_BYPASS", "LOOP_LIMITED", "LOOP_RX"),
    ],
    [
      ic("Q_LOOP_RX", NPN, "LOOP_RX", GND, "LOOP_OPEN"),
      r("LOOP_BASE_PD", "100k", "LOOP_RX", GND, "C25803"),
      r("LOOP_PU", "10k", VDD, "LOOP_OPEN", "C25804"),
      ic("U_LOOP", NOT, null, "LOOP_OPEN", GND, "LOOP_OK", VDD),
      ic("Q_LOOP_STATUS", AO, "LOOP_OK", GND, "INTERLOCK_OK_N"),
      c("LOOP_U", "100nF", VDD),
    ],
    [
      ic("U_BOARD_TEMP", TMP, "THERM_SET", GND, "THERM_OK", GND, VDD),
      r("THERM_SET", "30k", "THERM_SET", GND, "C22984"),
      r("THERM_PU", "10k", VDD, "THERM_OK", "C25804"),
      c("THERM", "100nF", VDD),
    ],
    [
      tp("LOOP_TEST", "LOOP_TEST"),
      r("LOOP_TEST_PD", "100k", "LOOP_TEST", GND, "C25803"),
      ic("Q_LOOP_TEST", N7002, "LOOP_TEST", GND, "LOOP_BACK"),
      tp("LOOP_OK", "LOOP_OK"),
      d("AUX_ESD", GND, AUX, "C5365398", "sod323"),
    ])

  const heartbeat = section("Fitted heartbeat supervisor · open bypass by default",
    [
      ic("U_KEEPALIVE", MONO, GND, "KEEPALIVE", "LOOP_OK", GND, "HB_EDGE_OK", "HB_CT", "HB_RT", VDD),
      r("KEEPALIVE_PD", "10k", "KEEPALIVE", GND, "C25804"),
      r("HB_RT1", "56k", VDD, "HB_RT_MID", "C23206"),
      r("HB_RT2", "12k", "HB_RT_MID", "HB_RT", "C22790"),
      c("HB_CT", "1uF", "HB_RT", "HB_CT", "C106858"),
      c("KEEPALIVE", "100nF", VDD),
    ],
    [
      r("HB_QUAL", "100k", "HB_EDGE_OK", "HB_RC", "C25803"),
      c("HB_QUAL", "2.2uF", "HB_RC", GND, "C125847", "0805"),
      d("HB_DISCHARGE", "HB_RC", "HB_DIS", "C2128", "sod323"),
      r("HB_DISCHARGE", "1k", "HB_DIS", "HB_EDGE_OK", "C21190"),
      ic("U_HB_INV", NOT, null, "HB_RC", GND, "HB_QUAL_N", VDD),
      c("HB_INV", "100nF", VDD),
    ],
    [
      ic("U_HB_QUAL", NOT, null, "HB_QUAL_N", GND, "HB_QUAL", VDD),
      ic("U_HB_OK", AND, "HB_EDGE_OK", "HB_QUAL", GND, "HB_ACTIVE_OK", VDD),
      r("HB_ISOLATE", "10k", "HB_ACTIVE_OK", "HB_OK", "C25804"),
      r("HB_PD", "100k", "HB_OK", GND, "C25803"),
      jumper("KEEPALIVE_BYPASS", VDD, "HB_OK"),
    ], [c("HB_QUAL_U", "100nF", VDD), c("HB_OK", "100nF", VDD),
    ])

  const permission = section("Shared permission · independent of either CH_EN",
    [
      ic("U_RUN_UV", REF_CMP, "RUN_UV_OK", GND, "RUN_UV_SENSE", "RUN_UV_REF", "RUN_UV_REF", VDD),
      r("RUN_UV_TOP", "100k", "VBUS_QUAL", "RUN_UV_SENSE", "C25803"),
      r("RUN_UV_BOT", "10k", "RUN_UV_SENSE", GND, "C25804"),
      ic("U_RUN_VBUS", AND, "RUN_UV_OK", "BUS_OV_OK", GND, "BUS_OK", VDD),
      ic("U_RUN_BIAS", AND, "PD_WINDOW_OK", "FAN_PG", GND, "BIAS_OK", VDD),
    ],
    [
      ic("U_RUN_POWER", AND, "BUS_OK", "BIAS_OK", GND, "POWER_OK", VDD),
      ic("U_RUN_LOOP", AND, "LOOP_OK", "HB_OK", GND, "HARD_OK", VDD),
      ic("U_RUN_SHARED", AND, "POWER_OK", "HARD_OK", GND, "SHARED_OK", VDD),
      tp("SHARED_OK", "SHARED_OK"),
    ],
    ["RUN_UV", "RUN_VBUS", "RUN_BIAS", "RUN_POWER", "RUN_LOOP", "RUN_SHARED"].map(name => c(name, "100nF", VDD)))

  return <>
    <Sheet name="LINK" title="Power–Control link and I²C" index={5} sections={[connector, i2c]} />
    <Sheet name="INTERLOCK" title="Hardware interlock and heartbeat" index={6} sections={[loop]} />
    <Sheet name="PERMISSIVE" title="Shared driver permission" index={7} sections={[heartbeat, permission]} />
  </>
}
