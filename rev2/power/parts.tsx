import { Fragment } from "react"
import { A_470531000 } from "../../imports/A_470531000"
import { TPS26630RGER } from "../../imports/TPS26630RGER"
import { USB4085_GF_A } from "../../imports/USB4085_GF_A"
import { XT30UPB_F30_G_Y } from "../../imports/XT30UPB_F30_G_Y"

const soic8 = "soic8_p1.27mm"
const dcu8 = <footprint>
  {/* TI DCU-8 land pattern, 0.50 mm lead pitch. */}
  {[0.75, 0.25, -0.25, -0.75].map((y, i) => <Pad key={i} pin={i + 1} x={-1.35} y={y} width={0.7} height={0.26} />)}
  {[-0.75, -0.25, 0.25, 0.75].map((y, i) => <Pad key={i} pin={i + 5} x={1.35} y={y} width={0.7} height={0.26} />)}
  <courtyardrect width={3.9} height={2.5} />
</footprint>
const dbv5 = "sot23-5"

export const USB = { jlc: "C7095263", mpn: "USB4085-GF-A", Native: USB4085_GF_A,
  pins: "CC1 GND1 VBUS1 DP1 DN1 SBU1 VBUS2 GND2 GND3 VBUS3 SBU2 DN2 DP2 CC2 VBUS4 GND4 SHELL" }
export const EFUSE = { jlc: "C1850276", mpn: "TPS26630RGER", Native: TPS26630RGER,
  pins: "IN1 IN2 B_GATE DRV IN_SYS UVLO OVP GND DVDT ILIM MODE SHDN IMON FLT PGTH PGOOD OUT1 OUT2 NC19 NC20 NC21 NC22 NC23 NC24 EP" }
export const AP = { jlc: "C24374260", mpn: "AP33772SDKZ-13-FA01",
  footprint: <footprint>
    {/* Diodes DKZ QFN4040: six pads per side and exposed pad 25. */}
    {Array.from({ length: 6 }, (_, i) => <Fragment key={i}>
      <Pad pin={i + 1} x={-2.05} y={1.25 - i * 0.5} width={0.7} height={0.28} />
      <Pad pin={i + 7} x={-1.25 + i * 0.5} y={-2.05} width={0.28} height={0.7} />
      <Pad pin={i + 13} x={2.05} y={-1.25 + i * 0.5} width={0.7} height={0.28} />
      <Pad pin={i + 19} x={1.25 - i * 0.5} y={2.05} width={0.28} height={0.7} />
    </Fragment>)}
    <Pad pin={25} x={0} y={0} width={2.8} height={2.8} />
    <courtyardrect width={5.3} height={5.3} />
  </footprint>,
  pins: "ISENP NC2 GND SDA SCL FLIP GPIO LED INT NC10 VSEL V18 OTP NC14 IFB CC2 CC1 DN DP V5V NC21 VOUT PWR_EN VCC EP" }
export const FAN = { jlc: "C240840", mpn: "47053-1000", Native: A_470531000,
  pins: "GND 12V TACH PWM" }
export const TEC = { jlc: "C108769", mpn: "XT30UPB-F30.G.Y", Native: XT30UPB_F30_G_Y, pins: "A B" }

export const LMR = { jlc: "C1858393", mpn: "LMR36510ADDAR", footprint: <footprint>
    {/* TI DDA-8 recommended land pattern. */}
    {[-1.905, -0.635, 0.635, 1.905].map((x, i) => <Pad key={i} pin={i + 1} x={x} y={-2.85} width={0.7} height={1.7} />)}
    {[1.905, 0.635, -0.635, -1.905].map((x, i) => <Pad key={i} pin={i + 5} x={x} y={2.85} width={0.7} height={1.7} />)}
    <Pad pin={9} x={0} y={0} width={3.5} height={2.5} />
    <courtyardrect width={5.5} height={7.9} />
  </footprint>,
  pins: "PGND VIN EN PG FB VCC BOOT SW EP" }
export const LDO = { jlc: "C404027", mpn: "TLV75533PDBVR", footprint: dbv5, pins: "IN GND EN NC OUT" }
export const LM = { jlc: "C91879", mpn: "LM5106MMX/NOPB", footprint: "vssop10_p0.5mm",
  pins: "VDD HB HO HS NC RDT EN IN VSS LO" }

export const NFET = { jlc: "C2760462", mpn: "CSD19531Q5A",
  footprint: <footprint>
    {/* TI Q5A recommended lands, rotated to put pin 1 at top left. */}
    {[1.92, 0.64, -0.64, -1.92].map((y, i) => <Pad key={i} pin={i + 1} x={-2.75} y={y} width={0.75} height={0.67} />)}
    {[-1.92, -0.64, 0.64, 1.92].map((y, i) => <Pad key={i} pin={i + 5} x={2.79} y={y} width={0.67} height={0.67} />)}
    <Pad pin={5} x={0.325} y={0} width={4.3} height={4.51} />
    <courtyardrect width={6.9} height={5.6} />
    <silkscreencircle pcbX={-3.1} pcbY={2.65} radius={0.15} />
  </footprint>,
  pins: "S1 S2 S3 G D1 D2 D3 D4" }
function Pad({ pin, x, y, width, height }: { pin: number; x: number; y: number; width: number; height: number }) {
  return <smtpad portHints={[`pin${pin}`]} pcbX={x} pcbY={y} shape="rect" width={width} height={height} />
}
export const nfet = (source: string, gate: string, drain: string) =>
  [source, source, source, gate, drain, drain, drain, drain] as const

export const AO = { jlc: "C20917", mpn: "AO3400A", footprint: "sot23", pins: "G S D" }
export const DUMP_FET = { jlc: "C7428943", mpn: "BSS138LT1G-VB", footprint: "sot23", pins: "G S D" }
export const BSS = { jlc: "C82045", mpn: "BSS138LT1G", footprint: "sot23", pins: "G S D" }
export const N7002 = { jlc: "C8545", mpn: "2N7002", footprint: "sot23", pins: "G S D" }
export const NPN = { jlc: "C20526", mpn: "MMBT3904", footprint: "sot23", pins: "B E C" }
export const TMP = { jlc: "C183087", mpn: "TMP709AIDBVR", footprint: dbv5,
  pins: "SET GND OT HYST VCC" }

export const INA226 = { jlc: "C49851", mpn: "INA226AIDGSR", footprint: "vssop10_p0.5mm",
  pins: "A1 A0 ALERT SDA SCL VS GND VBUS INM INP" }
export const INA241 = { jlc: "C19712054", mpn: "INA241A1IDDFR", footprint: "sot23-8",
  pins: "INM GND REF2 RGND OUT VS REF1 INP" }
export const CMP = { jlc: "C129325", mpn: "TLV3202AIDR", footprint: soic8,
  pins: "OUT1 IN1M IN1P GND IN2P IN2M OUT2 VCC" }
export const REF_CMP = { jlc: "C20345924", mpn: "TLV3012BIDBVR", footprint: "sot23-6",
  pins: "OUT GND INP INM REF VCC" }

// TI DGK0008A and DCT0008A land patterns, 0.65 mm pitch.
function i2cLandPattern(row: number, length: number, width: number) {
  const offsets = [0.975, 0.325, -0.325, -0.975]
  return <footprint>
    {offsets.map((y, i) => <Fragment key={i}>
      <Pad pin={i + 1} x={-row} y={y} width={length} height={width} />
      <Pad pin={8 - i} x={row} y={y} width={length} height={width} />
    </Fragment>)}
    <courtyardrect width={2 * row + length + 0.8} height={3.8} />
    <silkscreencircle pcbX={-row} pcbY={1.65} radius={0.15} />
  </footprint>
}

export const I2C = { jlc: "C1855780", mpn: "TCA9511ADGKR", footprint: i2cLandPattern(2.2, 1.4, 0.45),
  pins: "EN SCLOUT SCLIN GND READY SDAIN SDAOUT VCC" }
export const SHIFT = { jlc: "C123752", mpn: "PCA9306DCTR", footprint: i2cLandPattern(1.9, 1.1, 0.4),
  pins: "GND VREF1 SCL1 SDA1 SDA2 SCL2 VREF2 EN" }

export const XOR = { jlc: "C402161", mpn: "SN74LVC1G86DBVR", footprint: dbv5, pins: "A B GND Y VCC" }
export const AND = { jlc: "C7666", mpn: "SN74LVC1G08DBVR", footprint: dbv5, pins: "A B GND Y VCC" }
export const OR = { jlc: "C10096", mpn: "SN74LVC1G32DBVR", footprint: dbv5, pins: "A B GND Y VCC" }
export const NOT = { jlc: "C7835", mpn: "SN74LVC1G14DBVR", footprint: dbv5, pins: "NC A GND Y VCC" }
export const FF = { jlc: "C70285", mpn: "SN74LVC1G74DCUR", footprint: dcu8, pins: "CLK D QN GND Q CLR PRE VCC" }
export const MONO = { jlc: "C352969", mpn: "SN74LVC1G123DCUR", footprint: dcu8,
  pins: "A B CLR GND Q CEXT REXT VCC" }
export const ESD = { jlc: "C1972959", mpn: "TPD2E2U06DRLR",
  footprint: <footprint>
    {/* TI DRL-5 recommended land pattern. */}
    <Pad pin={1} x={-0.7} y={0.5} width={0.45} height={0.29} />
    <Pad pin={2} x={-0.7} y={0} width={0.45} height={0.29} />
    <Pad pin={3} x={-0.7} y={-0.5} width={0.45} height={0.29} />
    <Pad pin={4} x={0.7} y={-0.5} width={0.45} height={0.29} />
    <Pad pin={5} x={0.7} y={0.5} width={0.45} height={0.29} />
    <courtyardrect width={2.3} height={2} />
  </footprint>,
  pins: "NC1 NC2 IO1 GND IO2" }
