import { RP2040 } from "../../imports/RP2040"
import { W25Q128JVSIQ } from "../../imports/W25Q128JVSIQ"
import { ABM8_272_T3 } from "../../imports/ABM8_272_T3"
import { TS_1187A_B_A_B } from "../../imports/TS_1187A_B_A_B"
import { KT_0603R } from "../../imports/KT_0603R"
import { KT_0603Y } from "../../imports/KT_0603Y"
import { KT_0603YG } from "../../imports/KT_0603YG"
import { C, R } from "./passives"

const io = "MCU_SIGNALS"
const supply = "MCU_SUPPLY"
const boot = "MCU_BOOT"

const gpioNets = {
  pin2: "net.MCU_PWR_SDA", pin3: "net.MCU_PWR_SCL",
  pin4: "net.MCU_CH1_PWM", pin5: "net.MCU_CH1_DIR", pin6: "net.MCU_CH1_EN", pin7: "net.MCU_CH1_FAULT_N",
  pin8: "net.LED_RUN_DRIVE", pin9: "net.LED_FAULT_DRIVE",
  pin11: "net.MCU_CH2_PWM", pin12: "net.MCU_CH2_DIR", pin13: "net.MCU_CH2_EN", pin14: "net.MCU_CH2_FAULT_N",
  pin15: "net.MCU_FAN_PWM", pin17: "net.LOOP_TEST", pin18: "net.MCU_FAN_TACH_N",
  pin27: "net.MCU_KEEPALIVE", pin28: "net.MCU_LINK_PRESENT_N", pin29: "net.MCU_QWIIC_SDA", pin30: "net.MCU_QWIIC_SCL",
  pin31: "net.MCU_INTERLOCK_OK_N", pin32: "net.PROGRAM_PRESENT_N",
}

const unused = [16, 34, 35, 36, 37, 38, 39, 40, 41] as const
const decoupling = [
  ["IOVDD1", "100nF", "CTRL_3V3", -8.4, 5, -6.15, 0.600071, 180],
  ["IOVDD10", "100nF", "CTRL_3V3", -6.55, 5, -6.15, -2.999871, 180],
  ["IOVDD22", "100nF", "CTRL_3V3", -4.7, 5, -0.8, -7.275, 270],
  ["IOVDD33", "100nF", "CTRL_3V3", -2.85, 5, 3.87, -2.999871, 0],
  ["IOVDD42", "100nF", "CTRL_3V3", -1, 5, 3.87, 0.600071, 0],
  ["IOVDD49", "100nF", "CTRL_3V3", 0.85, 5, -0.49, -1.98, 180, "bottom"],
  ["ADC", "100nF", "CTRL_3V3", 2.7, 5, 4.3, 1.75, 0],
  ["USB_VDD", "100nF", "CTRL_3V3", 4.55, 5, -0.74, 3.545, 90],
  ["DVDD23", "100nF", "RP_CORE_1V1", 3, -4.5, 0.05, -7.275, 270],
  ["DVDD50", "100nF", "RP_CORE_1V1", 4.8, -4.5, -1.55, 3.48, 90],
  ["VREG_IN", "1uF", "CTRL_3V3", 6.4, 5, 2.55, 3.58, 90],
  ["VREG_OUT", "1uF", "RP_CORE_1V1", 6.6, -4.5, 1.1, 3.58, 90],
  ["MCU_BULK", "10uF", "CTRL_3V3", 8.25, 5, 4.54, -5.52, 90],
] as const

export function Microcontroller() {
  return <>
    <schematicsheet name={io} displayName="RP2040 I/O and status LEDs" sheetIndex={2} />
    <schematicsheet name={supply} displayName="RP2040 power and bypass" sheetIndex={3} />
    <schematicsheet name={boot} displayName="RP2040 clock, flash and recovery" sheetIndex={4} />
    <RP2040 name="U_MCU" pcbX={-1} pcbY={-2} schSheetName={io} noSchematicRepresentation
      noConnect={unused.map(pin => `pin${pin}` as const)}
      connections={{
        ...gpioNets,
        pin1: "net.CTRL_3V3", pin10: "net.CTRL_3V3", pin22: "net.CTRL_3V3", pin33: "net.CTRL_3V3",
        pin42: "net.CTRL_3V3", pin43: "net.CTRL_3V3", pin44: "net.CTRL_3V3", pin48: "net.CTRL_3V3", pin49: "net.CTRL_3V3",
        pin19: "net.GND", pin57: "net.GND", pin23: "net.RP_CORE_1V1", pin45: "net.RP_CORE_1V1", pin50: "net.RP_CORE_1V1",
        pin20: "net.XIN", pin21: "net.XOUT", pin24: "net.SWCLK", pin25: "net.SWDIO", pin26: "net.MCU_RUN",
        pin46: "net.RP_USB_DM", pin47: "net.RP_USB_DP",
        pin51: "net.QSPI_SD3", pin52: "net.QSPI_SCLK", pin53: "net.QSPI_SD0",
        pin54: "net.QSPI_SD2", pin55: "net.QSPI_SD1", pin56: "net.QSPI_SS",
      }} />
    <schematicbox name="U_MCU_IO" chipRef=".U_MCU" width={2.34} height={2.65} schX={-4} schY={2} schSheetName={io}
      pinLabels={{ pin2: "GPIO0", pin3: "GPIO1", pin4: "GPIO2", pin5: "GPIO3", pin6: "GPIO4", pin7: "GPIO5",
        pin8: "GPIO6", pin9: "GPIO7", pin11: "GPIO8", pin12: "GPIO9", pin13: "GPIO10", pin14: "GPIO11",
        pin15: "GPIO12", pin17: "GPIO14", pin18: "GPIO15", pin27: "GPIO16", pin28: "GPIO17", pin29: "GPIO18",
        pin30: "GPIO19", pin31: "GPIO20", pin32: "GPIO21" }}
      schPinArrangement={{ leftSide: [2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15, 18], rightSide: [8, 9, 17, 27, 28, 29, 30, 31, 32] }} />
    <schematicbox name="U_MCU_NC" chipRef=".U_MCU" width={2.4} height={1.27} schX={10} schY={2} schSheetName={io}
      pinLabels={{ pin16: "GPIO13", pin34: "GPIO22", pin35: "GPIO23", pin36: "GPIO24", pin37: "GPIO25",
        pin38: "GPIO26_ADC0", pin39: "GPIO27_ADC1", pin40: "GPIO28_ADC2", pin41: "GPIO29_ADC3" }}
      schPinArrangement={{ leftSide: [16, 34, 35, 36, 37], rightSide: [38, 39, 40, 41] }} />
    <schematicbox name="U_MCU_POWER" chipRef=".U_MCU" width={2.35} height={1.9} schX={-8} schY={-2} schSheetName={supply}
      pinLabels={{ pin1: "IOVDD6", pin10: "IOVDD5", pin22: "IOVDD4", pin33: "IOVDD3", pin42: "IOVDD2",
        pin49: "IOVDD1", pin43: "ADC_AVDD", pin48: "USB_VDD", pin44: ["VREG_VIN", "VREG_IN"], pin45: "VREG_VOUT",
        pin23: "DVDD2", pin50: "DVDD1", pin19: "TESTEN", pin57: "GND" }}
      schPinArrangement={{ leftSide: [1, 10, 22, 33, 42, 49], rightSide: [43, 48, 44, 45, 23, 50], bottomSide: [19, 57] }} />
    {decoupling.map(([name, value, net, schX, schY, pcbX, pcbY, pcbRotation, layer]) =>
      <C key={name} name={`C_${name}`} value={value} net={net} schSheetName={supply} sch={[schX, schY]} pcb={[pcbX, pcbY]} pcbRotation={pcbRotation} layer={layer} />)}

    <schematicbox name="U_MCU_BOOT" chipRef=".U_MCU" width={2.6} height={1.6} schX={0} schY={3.8} schSheetName={boot}
      pinLabels={{ pin20: "XIN", pin21: "XOUT", pin46: "USB_DM", pin47: "USB_DP", pin24: "SWCLK",
        pin25: ["SWDIO", "SWD"], pin26: "RUN", pin56: "QSPI_SS", pin52: "QSPI_SCLK",
        pin53: "QSPI_SD0", pin55: "QSPI_SD1", pin54: "QSPI_SD2", pin51: "QSPI_SD3" }}
      schPinArrangement={{ leftSide: [20, 21, 46, 47, 24, 25, 26], rightSide: [56, 52, 53, 55, 54, 51] }} />
    <W25Q128JVSIQ name="U_FLASH" schX={8.5} schY={3.8} pcbX={-2.48} pcbY={9.9} schSheetName={boot}
      schWidth={1.385} schHeight={1.77}
      schPinArrangement={{ leftSide: [1, 6, 5, 2, 3, 7], rightSide: [], topSide: [8], bottomSide: [4] }}
      connections={{ pin1: "net.QSPI_SS", pin2: "net.QSPI_SD1", pin3: "net.QSPI_SD2", pin4: "net.GND",
        pin5: "net.QSPI_SD0", pin6: "net.QSPI_SCLK", pin7: "net.QSPI_SD3", pin8: "net.CTRL_3V3" }} />
    <C name="C_FLASH" value="100nF" net="CTRL_3V3" schSheetName={boot} sch={[12, 6]} pcb={[-6.5, 14.12]} pcbRotation={180} />
    <R name="R_FLASH_CS" value="10k" from="CTRL_3V3" to="QSPI_SS" schSheetName={boot}
      sch={[5, 7]} pcb={[-7.05, 11.05]} vertical />
    <ABM8_272_T3 name="Y_MCU" schX={-8.8} schY={4.9} pcbX={-1} pcbY={-10.2} schSheetName={boot}
      connections={{ pin1: "net.XIN", pin2: "net.GND", pin3: "net.XOUT_CRYSTAL", pin4: "net.GND" }} />
    <C name="C_XIN" value="15pF" net="XIN" schSheetName={boot} sch={[-12, 1.5]} pcb={[-4.5, -10.2]} pcbRotation={180} />
    <C name="C_XOUT" value="15pF" net="XOUT_CRYSTAL" schSheetName={boot} sch={[-8, 1.5]} pcb={[2.5, -12.2]} />
    <R name="R_XOUT" value="1k" from="XOUT" to="XOUT_CRYSTAL" schSheetName={boot}
      sch={[-4.9, 4]} pcb={[2.63, -10.2]} pcbRotation={180} />
    <R name="R_RUN" value="10k" from="CTRL_3V3" to="MCU_RUN" schSheetName={boot}
      sch={[-11.5, -3.1]} pcb={[5.7, -11.5]} vertical />
    <C name="C_RUN" value="100nF" net="MCU_RUN" schSheetName={boot} sch={[-8.5, -6.5]} pcb={[4, -13.35]} />
    <TS_1187A_B_A_B name="SW_RESET" schSheetName={boot} schX={-5.5} schY={-6.5} pcbX={-5.4} pcbY={17.7}
      connections={{ pin1: "net.MCU_RUN", pin2: "net.MCU_RUN", pin3: "net.GND", pin4: "net.GND" }} />
    <R name="R_BOOTSEL" value="1k" from="BOOTSEL_SW" to="QSPI_SS" schSheetName={boot}
      sch={[6, -3.5]} pcb={[-2.3, -15.29]} />
    <TS_1187A_B_A_B name="SW_BOOTSEL" schSheetName={boot} schX={9.5} schY={-3.5} pcbX={3.1} pcbY={-17.2}
      connections={{ pin1: "net.BOOTSEL_SW", pin2: "net.BOOTSEL_SW", pin3: "net.GND", pin4: "net.GND" }} />
    {([
      ["SWDIO", 6.6, -6.3],
      ["SWCLK", 8.6, -6.3],
      ["CTRL_3V3", 10.6, -6.3],
      ["GND", 12.6, -6.3],
    ] as const).map(([name, pcbX, pcbY], index) =>
      <testpoint key={name} name={`TP_${name}`} footprintVariant="pad" padDiameter={1.5} doNotPlace
        schSheetName={boot} schX={-1 + index * 4} schY={-7.5} pcbX={pcbX} pcbY={pcbY}
        connections={{ pin1: `net.${name}` }} />)}

    <R name="R_LED_POWER" value="1k" from="CTRL_3V3" to="LED_POWER_A" schSheetName={io}
      sch={[-5, -4.5]} pcb={[2, 14.5]} vertical />
    <R name="R_LED_RUN" value="1k" from="LED_RUN_DRIVE" to="LED_RUN_A" schSheetName={io}
      sch={[1, -4.5]} pcb={[5.15, 14.05]} vertical />
    <R name="R_LED_FAULT" value="1k" from="LED_FAULT_DRIVE" to="LED_FAULT_A" schSheetName={io}
      sch={[7, -4.5]} pcb={[5.1, 15.56]} vertical />
    <KT_0603Y name="LED_POWER" schX={-5} schY={-7} schRotation={270} pcbX={2} pcbY={17}
      schSheetName={io} connections={{ pin1: "net.LED_POWER_A", pin2: "net.GND" }} />
    <KT_0603YG name="LED_RUN" schX={1} schY={-7} schRotation={270} pcbX={5} pcbY={17}
      schSheetName={io} connections={{ pin2: "net.LED_RUN_A", pin1: "net.GND" }} />
    <KT_0603R name="LED_FAULT" schX={7} schY={-7} schRotation={270} pcbX={5.6} pcbY={18.5}
      schSheetName={io} connections={{ pin1: "net.LED_FAULT_A", pin2: "net.GND" }} />
  </>
}
