import { EnableReadback } from "./enable-readback"
import { boardMounts, boardSize } from "./board-outline"
import { Fragment } from "react"
import { HUSB238_002DD } from "../../imports/HUSB238_002DD"
import { AO4407A } from "../../imports/AO4407A"
import { USB4085_GF_A } from "../../imports/USB4085_GF_A"
import { connectorPlacements } from "../assembly/connector-placement"
import { XT30UPB_F30_G_Y } from "../../imports/XT30UPB_F30_G_Y"
import { A_0451007_MRL } from "../../imports/A_0451007_MRL"
import { SMBJ22A } from "../../imports/SMBJ22A"
import { GRM31CC72A475KE11L } from "../parts/C237304"
import { PdInputProtection } from "./pd-input-protection"
import { AdjustablePowerStage } from "./power-stage"
import { ControlBlock } from "./control"
import { FanPowerBlock } from "./fan-power"
import { TecBridge } from "./tec-bridge"
import { TemperaturePorts } from "./temperature-ports"
import { RoutedCopper } from "./routed-copper"
import { savedCopper } from "./saved-copper"
import { A_0603WAF1001T5E as Resistor0603 } from "../../imports/A_0603WAF1001T5E"
import { CC0603KRX7R8BB105 as Capacitor1uF } from "../../imports/CC0603KRX7R8BB105"

export function GeneralPdDriverBoard({ schematicDisabled = false }: { schematicDisabled?: boolean } = {}) {
  // Exposed-pad thermal arrays require POFV; routing tests allow only the 13 exact pairs.
  return <board {...boardSize} layers={4} defaultViaTenting="both_sides"
    title="USB-C PD Peltier driver · adjustable CC/CV"
    minTraceWidth={0.2} minTraceToPadEdgeClearance={0.17} minPadEdgeToPadEdgeClearance={0.17}
    minViaEdgeToPadEdgeClearance={0.17} minViaHoleDiameter={0.3} minViaPadDiameter={0.6}
    minTraceToHoleEdgeClearance={0.25} minViaHoleEdgeToViaHoleEdgeClearance={0.25} minBoardEdgeClearance={0.3}
    pcbStyle={{ viaHoleDiameter: 0.3, viaPadDiameter: 0.6 }}
    isViaInPadAllowed routeRemaining={false} schematicDisabled={schematicDisabled}
    pcbSx={{
      "& silkscreentext": { visibility: "hidden" },
      "& group[name=OPERATOR_LABELS] silkscreentext": { visibility: "visible" },
    }}
    schTraceAutoLabelEnabled schMaxTraceDistance={8}>
    {boardMounts.map(([x, y]) =>
      <Fragment key={`${x},${y}`}>
        <hole pcbX={x} pcbY={y} diameter={3.2} />
        <keepout pcbX={x} pcbY={y} shape="circle" radius={3.75} layers={["top", "inner1", "inner2", "bottom"]} />
      </Fragment>)}
    <net name="GND" isGroundNet />
    <net name="TEC_POS" isPowerNet />
    <net name="OUTPUT_CURRENT_ADC" isPowerNet={false} />
    <net name="OUTPUT_VOLTAGE_ADC" isPowerNet={false} />
    <net name="INPUT_VOLTAGE_ADC" isPowerNet={false} />
    <net name="PROGRAM_VBUS_SENSE" isPowerNet={false} />
    <schematicsheet name="PD" displayName="USB-C PD input and negotiation" sheetIndex={1} />
    <schematicsheet name="POWER" displayName="Adjustable voltage and current limits" sheetIndex={2} />
    <schematicsheet name="LOGIC" displayName="USB programming and logic supplies" sheetIndex={3} />
    <schematicsheet name="MCU" displayName="RP2040 signals, flash and clock" sheetIndex={4} />
    <schematicsheet name="MCU_POWER" displayName="RP2040 power and decoupling" sheetIndex={5} />
    <schematicsheet name="MONITOR" displayName="Output permission and voltage/current monitoring" sheetIndex={6} />
    <schematicsheet name="DEBUG" displayName="Status LEDs and debug test pads" sheetIndex={7} />
    <schematicsheet name="FAN" displayName="Fixed 12 V fan power and tachometer" sheetIndex={8} />
    <schematicsheet name="SENSORS" displayName="Hot- and cold-side temperature probes" sheetIndex={9} />
    <USB4085_GF_A name="J_USB" {...connectorPlacements.J_USB} schX={-11} schY={4.2} schRotation={0} schSheetName="PD" schWidth={1.575}
      connections={{ pin1: "net.CC1", pin14: "net.CC2",
        pin2: "net.GND", pin8: "net.GND", pin9: "net.GND", pin16: "net.GND", pin17: "net.GND",
        pin3: "net.VBUS_RAW", pin7: "net.VBUS_RAW", pin10: "net.VBUS_RAW", pin15: "net.VBUS_RAW" }}
      noConnect={["pin4", "pin5", "pin6", "pin11", "pin12", "pin13"]} />
    <A_0451007_MRL name="F_USB" pcbX={-35.25} pcbY={22.65} pcbRotation={90}
      schX={-8} schY={3.5} schSheetName="PD"
      connections={{ pin1: "net.VBUS_RAW", pin2: "net.PD_SURGE_IN" }} />
    <SMBJ22A name="D_VBUS_TVS" pcbX={-28.75} pcbY={28.2} pcbRotation={270} layer="bottom"
      schX={-8} schY={-2} schRotation={270} schSheetName="PD"
      connections={{ pin1: "net.PD_SURGE_IN", pin2: "net.GND" }} />
    <HUSB238_002DD name="U_PD" pcbX={-23.5} pcbY={18.5} pcbRotation={270} schX={-2} schY={2.5}
      schSheetName="PD" schWidth={2.055} schHeight={1.465}
      schPinArrangement={{ leftSide: [4, 5, 2, 3], rightSide: [10, 6, 7], topSide: [1], bottomSide: [8, 9, 11] }}
      connections={{ pin1: "net.VBUS_FUSED", pin4: "net.CC1", pin5: "net.CC2",
        pin6: "net.I2C_SDA", pin7: "net.I2C_SCL", pin9: "net.PD_ISET",
        pin10: "net.PD_GATE_DRIVE", pin11: "net.GND" }}
      noConnect={["D_POS", "D_NEG", "VSET"]} />
    {/* Every parallel MOSFET source and drain pin is wired explicitly. */}
    <AO4407A name="Q_INPUT" pcbX={-25} pcbY={9} pcbRotation={90} schX={7.5} schY={5} schRotation={0} schSheetName="PD" />
    <trace from=".Q_INPUT > .pin1" to="net.PFET_SOURCE" />
    <trace from=".Q_INPUT > .pin2" to="net.PFET_SOURCE" />
    <trace from=".Q_INPUT > .pin3" to="net.PFET_SOURCE" />
    <trace from=".Q_INPUT > .pin4" to="net.PD_GATE" />
    <trace from=".Q_INPUT > .pin5" to="net.VBUS_FUSED" />
    <trace from=".Q_INPUT > .pin6" to="net.VBUS_FUSED" />
    <trace from=".Q_INPUT > .pin7" to="net.VBUS_FUSED" />
    <trace from=".Q_INPUT > .pin8" to="net.VBUS_FUSED" />
    <AO4407A name="Q_REVERSE" pcbX={-17.5} pcbY={9} pcbRotation={270} schX={13} schY={5} schRotation={0} schSheetName="PD" />
    <trace from=".Q_REVERSE > .pin1" to="net.PFET_SOURCE" />
    <trace from=".Q_REVERSE > .pin2" to="net.PFET_SOURCE" />
    <trace from=".Q_REVERSE > .pin3" to="net.PFET_SOURCE" />
    <trace from=".Q_REVERSE > .pin4" to="net.PD_GATE" />
    <trace from=".Q_REVERSE > .pin5" to="net.VBUS_QUALIFIED" />
    <trace from=".Q_REVERSE > .pin6" to="net.VBUS_QUALIFIED" />
    <trace from=".Q_REVERSE > .pin7" to="net.VBUS_QUALIFIED" />
    <trace from=".Q_REVERSE > .pin8" to="net.VBUS_QUALIFIED" />
    <GRM31CC72A475KE11L name="C_USB" pcbX={-23.7} pcbY={4.5} pcbRotation={0} schX={-8} schY={7} schRotation={270} schSheetName="PD"
      connections={{ pin1: "net.VBUS_FUSED", pin2: "net.GND" }} />
    <Capacitor1uF name="C_PD_VBUS" maxVoltageRating="25V" pcbX={-27.96} pcbY={17.250066}
      pcbRotation={180} schX={-5.5} schY={7} schRotation={270} schSheetName="PD"
      connections={{ pin1: "net.VBUS_FUSED", pin2: "net.GND" }} />
    <Resistor0603 name="R_PD_ISET" resistance="0" pcbX={-20.04} pcbY={17.250066}
      schX={0} schY={-2} schRotation={270} schSheetName="PD"
      manufacturerPartNumber="0603WAF0000T5E" supplierPartNumbers={{ jlcpcb: ["C21189"] }}
      connections={{ pin1: "net.PD_ISET", pin2: "net.GND" }} />
    <Resistor0603 name="R_GATE" resistance="5.1k" pcbX={-21.75} pcbY={12.5} pcbRotation={180} schX={3.5} schY={5} schRotation={0} schSheetName="PD"
      manufacturerPartNumber="0603WAF5101T5E" supplierPartNumbers={{ jlcpcb: ["C23186"] }}
      connections={{ pin1: "net.PD_GATE_DRIVE", pin2: "net.PD_GATE" }} />
    <Resistor0603 name="R_GATE_OFF" resistance="49.9k" pcbX={-18.7} pcbY={12.5} pcbRotation={0} schX={10.5} schY={2} schRotation={90} schSheetName="PD"
      manufacturerPartNumber="0603WAF4992T5E" supplierPartNumbers={{ jlcpcb: ["C23184"] }}
      connections={{ pin1: "net.PFET_SOURCE", pin2: "net.PD_GATE" }} />
    <diode name="D_PD_GATE_CLAMP" variant="zener" pcbX={-17.95} pcbY={15.1}
      schX={11.5} schY={-0.5} schRotation={90} schSheetName="PD"
      manufacturerPartNumber="BZT52C15S" supplierPartNumbers={{ jlcpcb: ["C2903906"] }}
      pinLabels={{ pin1: ["cathode", "neg"], pin2: ["anode", "pos"] }}
      footprint="diode_p2.5999mm_pw0.90mm_ph0.70mm_rounded0_cyw4mm_cyh1.80mm_cathodepin1"
      connections={{ pin1: "net.PFET_SOURCE", pin2: "net.PD_GATE" }} />
    <group schSheetName="PD">
      <schematictext text="USB-C PD INPUT · 5–20 V" schX={-11} schY={9.5} fontSize={0.35} anchor="left" />
      <schematictext text="HUSB238 address 0x08. RP2040 can select a source offer over I2C." schX={-11} schY={8.7} fontSize={0.22} anchor="left" />
      <schematictext text="Back-to-back P-FETs" schX={7.5} schY={8.5} fontSize={0.25} anchor="left" />
      <schematictext text="VSET open sets a 20 V ceiling. ISET = 0 Ω sets 1.25 A at boot." schX={-10} schY={-4.6} fontSize={0.22} anchor="left" />
      <netlabel net="GND" connection=".C_PD_VBUS > .pin2" schX={-5.5} schY={5.7} anchorSide="top" />
      <netlabel net="GND" connection=".R_PD_ISET > .pin2" schX={0} schY={-3.3} anchorSide="top" />
    </group>
    <PdInputProtection />
    <AdjustablePowerStage />
    <ControlBlock />
    <FanPowerBlock />
    <TemperaturePorts />
    <TecBridge />
    <XT30UPB_F30_G_Y name="J_TEC" {...connectorPlacements.J_TEC} schX={14} schY={1} schSheetName="TEC_BRIDGE"
      schPinArrangement={{ leftSide: [1, 2], rightSide: [] }}
      connections={{ pin1: "net.TEC_A", pin2: "net.TEC_B" }} />

    <EnableReadback />

    <group name="OPERATOR_LABELS">
      <silkscreentext pcbX={-33.5} pcbY={17.35} fontSize={2.2} anchorAlignment="center" text="PD" />
      <silkscreentext pcbX={-33} pcbY={-12.4} fontSize={2.2} anchorAlignment="center" text="PROG" />
      <silkscreentext pcbX={-19.1} pcbY={-31.6} fontSize={2.2} anchorAlignment="center" text="FAN" />
      <silkscreentext pcbX={-29.85} pcbY={-32.2} fontSize={2.2} anchorAlignment="center" text="1" />
      <silkscreentext pcbX={-15.3} pcbY={31.45} fontSize={2.2} anchorAlignment="center" text="HOT SURFACES" />
      <silkscreentext pcbX={-15} pcbY={35} fontSize={2.2} anchorAlignment="center" text="DISCONNECT USB BEFORE WIRING" />
      <silkscreentext pcbX={4.3} pcbY={32.8} fontSize={2.2} anchorAlignment="center" text="TEC A" />
      <silkscreentext pcbX={21.8} pcbY={32.8} fontSize={2.2} anchorAlignment="center" text="TEC B" />
      <silkscreentext pcbX={29} pcbY={16.45} fontSize={2.2} anchorAlignment="center" text="HOT" />
      <silkscreentext pcbX={27.95} pcbY={2.55} fontSize={2.2} anchorAlignment="center" text="COLD" />
      <silkscreentext pcbX={22.2} pcbY={0.85} fontSize={2.2} anchorAlignment="center" text="4 NC" />
      <silkscreentext pcbX={31.98} pcbY={1.7} pcbRotation={90} fontSize={2.2} anchorAlignment="center" text="1 3V3  2 DATA  3 GND" />
      <silkscreentext pcbX={23.7} pcbY={-17.27} fontSize={2.2} anchorAlignment="center" text="PWR" />
      <silkscreentext pcbX={28.2} pcbY={-13.95} fontSize={2.2} anchorAlignment="center" text="RUN" />
      <silkscreentext pcbX={30.3} pcbY={-17.27} fontSize={2.2} anchorAlignment="center" text="FLT" />
      <silkscreentext pcbX={2.2} pcbY={-26.65} fontSize={2.2} anchorAlignment="center" text="SWCLK" />
      <silkscreentext pcbX={-1.1} pcbY={-30.5} fontSize={2.2} anchorAlignment="center" text="SWDIO" />
      <silkscreentext pcbX={6.25} pcbY={-30} fontSize={2.2} anchorAlignment="center" text="RST" />
      <silkscreentext pcbX={1} pcbY={-32.5} fontSize={2.2} anchorAlignment="center" text="BOOTSEL" />
      <silkscreentext pcbX={10.5} pcbY={-32.65} fontSize={2.2} anchorAlignment="center" text="GND" />
      <silkscreentext pcbX={-22.2} pcbY={-21.15} fontSize={2.2} anchorAlignment="center" text="5V" />
      <silkscreentext pcbX={-5.95} pcbY={-21.45} fontSize={2.2} anchorAlignment="center" text="3V3" />
      <silkscreentext pcbX={-11} pcbY={-5.8} fontSize={2.2} anchorAlignment="center" text="SCL" />
      <silkscreentext pcbX={-10.25} pcbY={-14.3} fontSize={2.2} anchorAlignment="center" text="SDA" />
    </group>

    <group name="INPUT_TVS_LABEL" layer="bottom" pcbX={-28.75} pcbY={28.2}>
      <silkscreenpath strokeWidth={0.2} route={[
        { x: -1.45, y: -3.86 }, { x: -1.45, y: 3.89 }, { x: 1.45, y: 3.89 },
        { x: 1.45, y: -3.86 }, { x: -1.45, y: -3.86 },
      ]} />
      <silkscreenpath strokeWidth={0.32} route={[{ x: -1.45, y: -3.76 }, { x: 1.45, y: -3.76 }]} />
    </group>

    <group name="BOTTOM_POLARITY_MARKS" layer="bottom">
      {/* Bottom footprints mirror X in the finished board view. */}
      <silkscreenpath route={[{ x: 38.194, y: 17.313 }, { x: 38.356, y: 17.15 },
        { x: 38.356, y: 17.475 }, { x: 38.194, y: 17.313 }]} strokeWidth={0.1} />
      <silkscreenline x1={30.15} y1={-4.65} x2={29.25} y2={-4.65} strokeWidth={0.2} />
      <silkscreenpath route={[{ x: -11.48, y: -11.95 }, { x: -11.48, y: -12.33 }, { x: -11.88, y: -12.33 }]} strokeWidth={0.18} />
    </group>

    <RoutedCopper {...savedCopper} />
  </board>
}
