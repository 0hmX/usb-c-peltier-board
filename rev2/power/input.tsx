import { AND, AP, BSS, EFUSE, ESD, N7002, NFET, REF_CMP, USB, nfet } from "./parts"
import { Sheet, c, d, ic, passive, r, section, tp } from "./schematic"

const GND = "GND"
const RAW = "VBUS_FUSED_RAW"
const ATTACH = "VBUS_ATTACH"
const BUS = "VBUS_QUAL"
const VDD = "LOGIC_3V3"

export function Input() {
  const usb = section("USB-C receptacle and raw surge protection",
    [
      ic("J_PD", USB, "CC1_RAW", GND, "VBUS_PORT", null, null, null, "VBUS_PORT", GND, GND,
        "VBUS_PORT", null, null, null, "CC2_RAW", "VBUS_PORT", GND, GND),
      passive("fuse", "F_PD", "7A", "VBUS_PORT", RAW, "C99548", "smdpads2_p4.66mm_pw2.91mm_ph2.91mm"),
      d("VBUS_TVS", GND, RAW, "C224015", "smb"),
      c("VBUS_RAW", "4.7uF", RAW, GND, "C237304", "1206"),
    ],
    [
      r("CC1_RD", "5.1k", "CC1", GND, "C23186"),
      r("CC2_RD", "5.1k", "CC2", GND, "C23186"),
      r("CC1", "0", "CC1_RAW", "CC1", "C21189"),
      r("CC2", "0", "CC2_RAW", "CC2", "C21189"),
      ic("D_CC", ESD, null, null, "CC1_RAW", GND, "CC2_RAW"),
    ])
  const reverse = section("TPS26630 reverse blocking, 24 V OV and ~5.6 A limit",
    [
      ic("Q_BFET", NFET, ...nfet(RAW, "BFET_GATE", "EFUSE_IN")),
      ic("Q_BFET_PULLDOWN", BSS, "BFET_DRV", RAW, "BFET_GATE"),
      ic("U_EFUSE", EFUSE, "EFUSE_IN", "EFUSE_IN", "BFET_GATE", "BFET_DRV", RAW, "EFUSE_UV",
        "EFUSE_OV", GND, "EFUSE_SLEW", "EFUSE_ILIM", GND, "EFUSE_SHDN", null,
        null, GND, null, ATTACH, ATTACH, null, null, null, null, null, null, GND),
      c("EFUSE_OUT", "100nF", ATTACH),
    ],
    [
      r("EFUSE_UV_TOP", "24k", RAW, "EFUSE_UV", "C23352"),
      r("EFUSE_UV_BOT", "10k", "EFUSE_UV", GND, "C25804"),
      r("EFUSE_OV_TOP", "182k", RAW, "EFUSE_OV_MID", "C22894"),
      r("EFUSE_OV_TRIM", "10k", "EFUSE_OV_MID", "EFUSE_OV", "C25804"),
      r("EFUSE_OV_BOT", "10k", "EFUSE_OV", GND, "C25804"),
      r("EFUSE_ILIM", "3.24k", "EFUSE_ILIM", GND, "C273779"),
      c("EFUSE_SLEW", "10nF", "EFUSE_SLEW", GND, "C1589"),
    ], [tp("EFUSE_SHDN", "EFUSE_SHDN")])

  const pd = section("AP33772S FA01 at 0x52",
    [
      ic("U_PD", AP, ATTACH, null, GND, "PD_SDA", "PD_SCL", null, null, null, null, null, null,
        "PD_1V8", "PD_OTP", null, "PD_IFB", "CC2", "CC1", null, null, "PD_5V", null,
        "PD_VOUT", "PD_PWR_EN", "PD_SWITCH_IN", GND),
      r("PD_SHUNT", "0.005", ATTACH, "PD_SWITCH_IN", "C2988648", "1206"),
      r("PD_VOUT", "220", BUS, "PD_VOUT", "C22962"),
      c("PD_VCC", "1uF", "PD_SWITCH_IN", GND, "C28323", "0805"),
    ],
    [
      c("PD_1V8", "100nF", "PD_1V8"),
      c("PD_IFB", "100nF", "PD_IFB"),
      c("PD_5V", "1uF", "PD_5V", GND, "C106858"),
      r("PD_OTP", "10k", "PD_OTP", GND, "C13564"),
      tp("PD_PWR_EN", "PD_PWR_EN"),
    ])

  const switchFets = section("Common-source load switch",
    [
      ic("Q_PD_IN", NFET, ...nfet("PD_SWITCH_SRC", "PD_GATE", "PD_SWITCH_IN")),
      ic("Q_PD_OUT", NFET, ...nfet("PD_SWITCH_SRC", "PD_GATE", BUS)),
      r("PD_GATE", "4.7k", "PD_PWR_EN", "PD_GATE", "C23162"),
      r("PD_VGS", "1M", "PD_GATE", "PD_SWITCH_SRC", "C22935"),
      d("PD_VGS", "PD_SWITCH_SRC", "PD_GATE", "C14643", "sod323"),
    ],
    [
      c("PD_SLEW", "4.7nF", "PD_GATE", "PD_SWITCH_SRC", "C106218"),
      { ...c("BUS_BULK", "100uF", BUS, GND, "C454360", "smdpads2_p5.34mm_pw3.5mm_ph1.2mm_cyw9.35mm_cyh7.1mm"), polarized: true },
      c("BUS_HF", "10uF", BUS, GND, "C92856", "1210"),
      r("BUS_BLEED", "100k", BUS, GND, "C25803"),
      tp("BUS", BUS),
    ])

  const qualification = section("Attach-side SPR window and normally asserted gate inhibit",
    [
      ic("U_PD_UV", REF_CMP, "PD_UV_OK", GND, "PD_UV_SENSE", "PD_UV_REF", "PD_UV_REF", VDD),
      ic("U_PD_OV", REF_CMP, "PD_OV_OK", GND, "PD_OV_REF", "PD_OV_SENSE", "PD_OV_REF", VDD),
      ic("U_PD_WIN", AND, "PD_UV_OK", "PD_OV_OK", GND, "PD_WINDOW_OK", VDD),
      c("PD_UV", "100nF", VDD),
      c("PD_OV", "100nF", VDD),
      c("PD_WIN", "100nF", VDD),
    ],
    [
      r("PD_UV_TOP", "100k", ATTACH, "PD_UV_SENSE", "C25803"),
      r("PD_UV_BOT", "10k", "PD_UV_SENSE", GND, "C25804"),
      r("PD_OV_TOP", "169k", ATTACH, "PD_OV_SENSE", "C137791"),
      r("PD_OV_BOT", "10k", "PD_OV_SENSE", GND, "C25804"),
    ],
    [
      r("INHIBIT_PULL", "100k", ATTACH, "PD_INHIBIT", "C25803"),
      d("INHIBIT_VGS", GND, "PD_INHIBIT", "C14643", "sod323"),
      ic("Q_WINDOW_RELEASE", N7002, "PD_WINDOW_OK", GND, "PD_INHIBIT"),
      ic("Q_INHIBIT", N7002, "PD_INHIBIT", GND, "PD_GATE_SINK"),
      r("GATE_SINK", "2.2k", "PD_GATE", "PD_GATE_SINK", "C4190"),
    ])

  return <>
    <Sheet name="INPUT" title="USB-C · Fuse and surge protection" index={0} sections={[usb, reverse]} />
    <Sheet name="SINK" title="USB PD · AP33772S and load switch" index={1} sections={[pd, switchFets]} />
    <Sheet name="SPR" title="USB PD · SPR load-switch qualification" index={2} sections={[qualification]} />
  </>
}
