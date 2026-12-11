// Electrical branches and their length limits; hand-placed copper lives in saved-copper.ts.
export function PowerStageRouting() {
  return <>
    <trace name="SW1_TO_INDUCTOR" from={".U_DRIVER > .pin8"} to={".L_OUT > .pin1"} thickness={0.22} />
    <trace name="SW2_TO_INDUCTOR" from={".U_DRIVER > .pin10"} to={".L_OUT > .pin2"} thickness={0.22} />
    <trace name="VIN_BYPASS" from={".U_DRIVER > .pin7"} to={".C_DRIVER_INPUT_HF > .pin1"} thickness={0.22} maxLength={4} />
    <trace name="VOUT_BYPASS" from={".U_DRIVER > .pin11"} to={".C_DRIVER_OUTPUT_HF > .pin1"} thickness={0.22} maxLength={4} />
    <trace name="VOUT_CERAMIC_FEED" from={".C_DRIVER_OUTPUT_HF > .pin1"} to={".C_DRIVER_OUT1 > .pin1"} thickness={1} maxLength={11} />
    <trace name="BOOT1_CHARGE" from={".U_DRIVER > .pin20"} to={".C_DRIVER_BOOT1 > .pin1"} thickness={0.2} />
    <trace name="BOOT2_CHARGE" from={".U_DRIVER > .pin19"} to={".C_DRIVER_BOOT2 > .pin1"} thickness={0.2} />
    <trace name="BOOT1_RETURN" from={".U_DRIVER > .pin8"} to={".C_DRIVER_BOOT1 > .pin2"} thickness={0.2} />
    <trace name="BOOT2_RETURN" from={".U_DRIVER > .pin10"} to={".C_DRIVER_BOOT2 > .pin2"} thickness={0.2} />
    <trace name="VCC_BYPASS" from={".U_DRIVER > .pin18"} to={".C_DRIVER_VCC > .pin1"} thickness={0.25} maxLength={3} />
    <trace name="VCC_HF_BYPASS" from={".C_DRIVER_VCC > .pin1"} to={".C_DRIVER_VCC_HF > .pin1"} thickness={0.4} maxLength={3} />
    <trace name="ISP_ADC_INPUT" from={".U_DRIVER > .pin12"} to={".C_CURRENT_FILTER > .pin1"} thickness={0.2} />
    <trace name="ISN_ADC_INPUT" from={".U_DRIVER > .pin13"} to={".C_CURRENT_FILTER > .pin2"} thickness={0.2} />
    <trace name="ISP_FILTER_OUT" from={".R_ISP_FILTER > .pin2"} to={".C_CURRENT_FILTER > .pin1"} thickness={0.2} />
    <trace name="ISN_FILTER_OUT" from={".R_ISN_FILTER > .pin2"} to={".C_CURRENT_FILTER > .pin2"} thickness={0.2} />
    <trace name="ISP_KELVIN" from={".R_SENSE > .pin1"} to={".R_ISP_FILTER > .pin1"} thickness={0.2} />
    <trace name="ISN_KELVIN" from={".R_SENSE > .pin2"} to={".R_ISN_FILTER > .pin1"} thickness={0.2} />
    <trace name="FREQUENCY_SET" from={".U_DRIVER > .pin6"} to={".R_DRIVER_FSW > .pin1"} thickness={0.2} />
    <trace name="COMP_INPUT" from={".U_DRIVER > .pin15"} to={".R_COMP > .pin1"} thickness={0.2} />
    <trace name="COMP_ZERO" from={".R_COMP > .pin2"} to={".C_COMP_ZERO > .pin1"} thickness={0.2} />
    <trace name="COMP_POLE" from={".R_COMP > .pin1"} to={".C_COMP_POLE > .pin1"} thickness={0.25} />
    <trace name="VIN_HF_RETURN" from={".U_DRIVER > .pin9"} to={".C_DRIVER_INPUT_HF > .pin2"} thickness={0.3} maxLength={5.1} />
    <trace name="VOUT_HF_RETURN" from={".U_DRIVER > .pin9"} to={".C_DRIVER_OUTPUT_HF > .pin2"} thickness={0.3} maxLength={5.1} />
    <trace name="COMP_POLE_RETURN" from={".C_COMP_POLE > .pin2"} to={".C_DRIVER_VCC > .pin2"} thickness={0.25} maxLength={5} />
    <trace name="COMP_ZERO_RETURN" from={".C_COMP_ZERO > .pin2"} to={".C_COMP_POLE > .pin2"} thickness={0.25} />
    <trace name="FREQUENCY_SET_RETURN" from={".R_DRIVER_FSW > .pin2"} to={".C_COMP_POLE > .pin2"} thickness={0.25} />
    <trace name="DRIVER_VCC_RETURN" from={".U_DRIVER > .pin17"} to={".C_DRIVER_VCC > .pin2"} thickness={0.2} maxLength={12} />
    <trace from={".U_DRIVER > .pin2"} to={"net.GND"} thickness={0.2} />
    <trace from={".U_DRIVER > .pin5"} to={"net.GND"} thickness={0.2} />
    <trace from={".U_DRIVER > .pin21"} to={"net.GND"} thickness={0.2} />
  </>
}
