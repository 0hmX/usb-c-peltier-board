# Rev-2 Power routing status

The saved 94 × 84 mm, 4-layer layout has **124 open nets** and **235 additional copper islands**. Hardware is untested. Complete routing before fabrication.

| Measured layout | Open nets | Additional copper islands |
| --- | ---: | ---: |
| PR #95 | 153 | 329 |
| PR #97 | 131 | 251 |
| Move PWM startup dwell to Control | 125 | 239 |
| Grouped placement before local routing | 136 | 297 |
| Replay accepted block-local routes | 129 | 289 |
| Join block interfaces | 125 | 283 |
| Add split inner2 pours | 129 | 285 |
| Route rail takeoffs to inner2 | 129 | 279 |
| Grow to 110 × 95 mm and re-place the watchdog cells | 131 | 288 |
| Route in the expanded four-layer outline | 125 | 280 |
| Add two internal signal layers | 125 | 280 |
| Route on the six-layer candidate | 124 | 279 |
| Saved four-layer draft with split pours and CH1 permission routed | 124 | 235 |

The saved copper has 0 shorts, 0 clearance violations, 0 undocumented SMT drill violations and 1.05 mm minimum copper-to-edge clearance.

![Open copper islands by pad location](previews/pcb-open-islands.png)

## Bounded routing trials

The block pass grouped the two instances of `Channel`, the PD input, regulator/fan, and the control link. The KRT preset routed block-local connections before trying shared interfaces. Its block-wide runs stopped at unresolved connections. Smaller batches produced 36 local proposals, of which seven survived copper and drill checks. The separate inner2 pour pass branched from that block-local snapshot. It reduced the number of islands and left the open-net count at 129.

The 110 × 95 mm trials re-placed both PWM watchdog cells on the added right-hand strip while preserving the USB-C insertion edge. The four-layer pass used the outer layers for new signal routes. The six-layer pass added inner3 and inner4 while keeping inner1 for GND and inner2 for the split rails. The six-layer run produced 35 proposals and one passed the copper and drill checks. Both grown candidates reopened connections verified by the previous layout, including the `VBUS_ATTACH` branch, `HB_RT`, `HB_RT_MID` and `THERM_OK`. The saved layout retains the 94 × 84 mm four-layer placement, the functional groups and split pours, and closes `CH1_PERMIT` using copper from the block pass.

| Area | Remaining obstruction |
| --- | --- |
| USB-C and PD | `CC1_RAW` and `CC2_RAW` remain open at the receptacle; the shell and through-hole lands restrict the bottom-side escape. `CC1`, `CC2` and `PD_SDA` still need clear exits at the AP33772S bottom-side pin rows. |
| Bridge drivers | `CH1_HBA`, `CH1_HOA`, `CH2_HBA` and `CH2_HOA` remained unroutable from the close-pitch LM5106 pads in the bounded passes. The switch-node paths and POFV arrays leave too few legal through-via launch points. |
| Distributed rails | The inner2 copper reaches existing rail vias, and the `TP_AUX` takeoff feeds the AUX_5V pour. Many 3.3 V decouplers and right-hand AUX_5V loads still lack access to their rail. The splits need more local takeoffs and links across the domain boundaries. |
| Control and fan | KRT returned no path for several top-level joins including `CH1_EN`, `SHARED_OK` and `LOCAL_SCL`. The cable-interface PTHs and existing copper constrain the exits. The two regulator pin rows still need local breakout for `AUX_BOOT`, `AUX_SW`, `FAN_BOOT` and `FAN_SW`. |

## Open nets on the saved layout

Representative pins are outside each net’s largest copper island.

| Net | Copper islands | Representative pins |
| --- | ---: | --- |
| `AUX_5V` | 10 | `CH1_C_I_WINDOW.1`, `CH1_U_SENSE.6`, `CH2_C_I_SENSE.1`, `CH2_U_SENSE.6`, `CH1_C_I_SENSE.1` |
| `AUX_BOOT` | 2 | `U_AUX.7` |
| `AUX_SW` | 3 | `L_AUX.1`, `U_AUX.8` |
| `BFET_DRV` | 2 | `U_EFUSE.4` |
| `BIAS_12V` | 7 | `CH1_C_DRV_A.1`, `C_FAN_OUT_2.1`, `CH1_C_DRV_B.1`, `CH2_C_DRV_B.1`, `CH2_U_DRV_B.1` |
| `BIAS_OK` | 2 | `U_RUN_POWER.2` |
| `BUS_OV_OK` | 2 | `U_RUN_VBUS.2` |
| `BUS_OV_REF` | 2 | `U_BUS_OV.5` |
| `CC1` | 3 | `R_CC1_RD.1`, `U_PD.17` |
| `CC1_RAW` | 2 | `J_PD.1` |
| `CC2` | 3 | `R_CC2_RD.1`, `U_PD.16` |
| `CC2_RAW` | 2 | `J_PD.14` |
| `CH1_ARM` | 2 | `CH1_U_PERMISSION.1` |
| `CH1_DIR` | 2 | `R_CH1_DIR_PD.1` |
| `CH1_DIR_LATCH` | 2 | `CH1_U_POL_A.2` |
| `CH1_DTA` | 2 | `CH1_U_DRV_A.6` |
| `CH1_DTB` | 2 | `CH1_U_DRV_B.6` |
| `CH1_EN` | 3 | `CH1_U_ARM.1`, `R_CH1_EN_PD.1` |
| `CH1_EN_A` | 2 | `CH1_R_EN_A.2` |
| `CH1_EN_B` | 2 | `CH1_U_DRV_B.7` |
| `CH1_EN_N` | 2 | `CH1_U_REARM.2` |
| `CH1_FAST_OK` | 2 | `CH1_U_SAFE.1` |
| `CH1_FAULT_N` | 3 | `D_LINK_CH1B.5`, `J_LINK.12` |
| `CH1_HBA` | 2 | `CH1_U_DRV_A.2` |
| `CH1_HBB` | 2 | `CH1_U_DRV_B.2` |
| `CH1_HOA` | 2 | `CH1_U_DRV_A.3` |
| `CH1_HOB` | 2 | `CH1_U_DRV_B.3` |
| `CH1_IN_A` | 3 | `CH1_U_POL_A.4`, `CH1_U_POL_B.2` |
| `CH1_IN_B` | 2 | `CH1_U_POL_B.4` |
| `CH1_ISENSE` | 2 | `CH1_U_SENSE.5` |
| `CH1_I_HIGH_OK` | 2 | `CH1_U_WINDOW.7` |
| `CH1_I_LO` | 4 | `CH1_R_I_DIV_BOT.1`, `CH1_R_I_DIV_MID.2`, `CH1_U_WINDOW.2` |
| `CH1_I_LOW_OK` | 2 | `CH1_U_WINDOW.1` |
| `CH1_I_OK` | 2 | `CH1_U_SHORT_OK.4` |
| `CH1_LOA` | 2 | `CH1_U_DRV_A.10` |
| `CH1_LOB` | 2 | `CH1_U_DRV_B.10` |
| `CH1_PWM` | 3 | `J_LINK.11`, `R_CH1_PWM_PD.1` |
| `CH1_PWM_CT` | 2 | `CH1_U_PWM_WD.6` |
| `CH1_PWM_OK` | 3 | `CH1_U_PWM_OR_OFF.1`, `CH1_U_PWM_WD.5` |
| `CH1_PWM_OR_OFF` | 2 | `CH1_U_SAFE.2` |
| `CH1_REARM` | 2 | `CH1_U_REARM.4` |
| `CH1_SAFE` | 3 | `CH1_U_REARM.1`, `CH1_U_SAFE.4` |
| `CH1_TEC_A` | 2 | `CH1_U_MON_A.8` |
| `CH2_ARM` | 2 | `CH2_U_PERMISSION.1` |
| `CH2_CLAMP` | 2 | `CH2_Q_CLAMP_B.1` |
| `CH2_DIR` | 3 | `D_LINK_CH2A.5`, `R_CH2_DIR_PD.1` |
| `CH2_DTA` | 2 | `CH2_U_DRV_A.6` |
| `CH2_EN` | 5 | `CH2_U_ARM.1`, `CH2_U_DIR.1`, `CH2_U_EN_N.2`, `R_CH2_EN_PD.1` |
| `CH2_EN_B` | 3 | `CH2_R_EN_B.2`, `CH2_U_DRV_B.7` |
| `CH2_EN_N` | 3 | `CH2_U_PWM_OR_OFF.2`, `CH2_U_REARM.2` |
| `CH2_FAULT_N` | 2 | `CH2_Q_FAULT.3` |
| `CH2_GLB` | 3 | `CH2_R_GL_B.2`, `CH2_R_GL_OFF_B.1` |
| `CH2_HBA` | 2 | `CH2_U_DRV_A.2` |
| `CH2_HBB` | 2 | `CH2_U_DRV_B.2` |
| `CH2_HOA` | 2 | `CH2_U_DRV_A.3` |
| `CH2_HOB` | 2 | `CH2_U_DRV_B.3` |
| `CH2_IN_A` | 3 | `CH2_U_POL_A.4`, `CH2_U_POL_B.2` |
| `CH2_IN_B` | 2 | `CH2_U_POL_B.4` |
| `CH2_I_HI` | 4 | `CH2_R_I_DIV_MID.1`, `CH2_R_I_DIV_TOP.2`, `CH2_U_WINDOW.5` |
| `CH2_I_LO` | 2 | `CH2_R_I_DIV_BOT.1` |
| `CH2_I_OK` | 2 | `CH2_U_SHORT_OK.4` |
| `CH2_LOA` | 2 | `CH2_U_DRV_A.10` |
| `CH2_PERMIT` | 2 | `CH2_U_CLAMP.2` |
| `CH2_PWM` | 3 | `D_LINK_CH2B.3`, `R_CH2_PWM_PD.1` |
| `CH2_PWM_CT` | 2 | `CH2_U_PWM_WD.6` |
| `CH2_PWM_OK` | 2 | `CH2_U_PWM_WD.5` |
| `CH2_PWM_OR_OFF` | 2 | `CH2_U_SAFE.2` |
| `CH2_PWM_RT` | 2 | `CH2_R_PWM_RT.2` |
| `CH2_REARM` | 3 | `CH2_R_REARM.1`, `CH2_U_REARM.4` |
| `CH2_SAFE` | 3 | `CH2_U_REARM.1`, `CH2_U_SAFE.4` |
| `CH2_SWB` | 2 | `CH2_C_BOOT_B.2` |
| `DUMP_5V` | 2 | `D_DUMP_BIAS.1` |
| `DUMP_GATE` | 3 | `Q_DUMP.1`, `R_DUMP_HYST.1` |
| `FAN_12V` | 2 | `J_FAN.2` |
| `FAN_BOOT` | 2 | `U_FAN.7` |
| `FAN_FB` | 3 | `R_FAN_FB_TOP.2`, `U_FAN.5` |
| `FAN_PG` | 2 | `U_RUN_BIAS.2` |
| `FAN_PWM` | 2 | `J_LINK.17` |
| `FAN_SW` | 3 | `L_FAN.1`, `U_FAN.8` |
| `FAN_TACH_FILT` | 2 | `D_FAN_TACH_CLAMP.1` |
| `FAN_TACH_N` | 2 | `J_LINK.18` |
| `FAN_VCC` | 2 | `U_FAN.6` |
| `GND` | 4 | `CH2_C_DIR.2`, `CH2_U_DRV_A.9`, `CH2_U_PWM_WD.4` |
| `HARD_OK` | 2 | `U_RUN_SHARED.2` |
| `HB_ACTIVE_OK` | 2 | `U_HB_OK.4` |
| `HB_CT` | 2 | `U_KEEPALIVE.6` |
| `HB_EDGE_OK` | 2 | `U_KEEPALIVE.5` |
| `HB_QUAL_N` | 2 | `U_HB_QUAL.2` |
| `HB_RC` | 3 | `C_HB_QUAL.1`, `U_HB_INV.2` |
| `I2C_READY` | 2 | `U_LINK_I2C.5` |
| `INTERLOCK_OK_N` | 3 | `J_LINK.20`, `Q_LOOP_STATUS.3` |
| `KEEPALIVE` | 3 | `J_LINK.19`, `U_KEEPALIVE.2` |
| `LINK_SCL_IN` | 2 | `U_LINK_I2C.3` |
| `LINK_SDA_IN` | 2 | `U_LINK_I2C.6` |
| `LOCAL_SCL` | 7 | `CH1_U_MON_A.5`, `CH1_U_MON_B.5`, `CH2_U_MON_A.5`, `R_LOCAL_SCL_PU.2`, `U_AP_SHIFT.3` |
| `LOCAL_SDA` | 4 | `CH2_U_MON_A.2`, `CH1_U_MON_A.4`, `U_AP_SHIFT.4` |
| `LOGIC_3V3` | 47 | `CH1_C_ARM.1`, `CH1_C_CLAMP.1`, `CH1_U_POL_A.5`, `CH1_U_ARM.5`, `CH2_U_EN_N.5` |
| `LOOP_BACK` | 3 | `J_LINK.7`, `R_LOOP_BACK.1` |
| `LOOP_LIMITED` | 2 | `JP_THERM_BYPASS.1` |
| `LOOP_OK` | 3 | `TP_LOOP_OK.1`, `U_KEEPALIVE.3` |
| `LOOP_OPEN` | 2 | `U_LOOP.2` |
| `LOOP_OUT` | 2 | `R_LOOP_SEND.2` |
| `LOOP_RX` | 3 | `Q_THERM.2`, `R_LOOP_BASE_PD.1` |
| `LOOP_TEST` | 2 | `Q_LOOP_TEST.1` |
| `PD_1V8` | 2 | `U_PD.12` |
| `PD_5V` | 3 | `R_PD_SCL_PU.1`, `U_PD.20` |
| `PD_GATE` | 2 | `Q_PD_IN.4` |
| `PD_IFB` | 2 | `U_PD.15` |
| `PD_OV_OK` | 2 | `U_PD_WIN.2` |
| `PD_OV_SENSE` | 2 | `U_PD_OV.4` |
| `PD_PWR_EN` | 2 | `U_PD.23` |
| `PD_SDA` | 3 | `U_AP_SHIFT.5`, `U_PD.4` |
| `PD_SHIFT_EN` | 2 | `R_PD_SHIFT.2` |
| `PD_SWITCH_SRC` | 2 | `C_PD_SLEW.2` |
| `PD_UV_OK` | 2 | `U_PD_WIN.1` |
| `PD_UV_SENSE` | 2 | `R_PD_UV_TOP.2` |
| `PD_WINDOW_OK` | 2 | `U_RUN_BIAS.1` |
| `POWER_OK` | 2 | `U_RUN_SHARED.1` |
| `PWR_SCL` | 2 | `J_LINK.4` |
| `PWR_SDA` | 2 | `J_LINK.3` |
| `RUN_UV_OK` | 2 | `U_RUN_VBUS.1` |
| `RUN_UV_SENSE` | 3 | `R_RUN_UV_TOP.2`, `U_RUN_UV.3` |
| `SHARED_OK` | 5 | `TP_SHARED_OK.1`, `CH2_U_DIR.6`, `CH2_U_FAST_OK.1`, `CH2_U_PWM_WD.3` |
| `VBUS_QUAL` | 7 | `R_BUS_OV_TOP.1`, `CH1_D_A_HIGH.1`, `CH1_D_B_HIGH.1`, `CH2_D_B_HIGH.1`, `R_DUMP_TOP.1` |
