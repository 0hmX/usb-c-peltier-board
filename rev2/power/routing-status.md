# Rev-2 Power routing status

The 94 × 84 mm Power module has **125 open nets** and 239 additional copper islands after the PWM qualification simplification. Hardware is untested. Complete routing before fabrication.

| Verified layout | Open nets | Additional copper islands |
| --- | ---: | ---: |
| PR #95 baseline | 153 | 329 |
| Local tscircuit routing by functional group | 138 | 270 |
| Placement adjustment and inner-layer routing | 131 | 252 |
| PR #97 baseline after ground stitch | 131 | 251 |
| PWM startup dwell moved to Control | 125 | 239 |

The exact copper check reports zero shorts, clearance violations, and undocumented SMT drill violations. Minimum copper-to-edge clearance is 1.05 mm. The 83 POFV sites and the saved power and Kelvin routes remain in the layout.

![Open copper islands by pad location](previews/pcb-open-islands.png)

## Congestion and proposed layout changes

The local tscircuit capacity router stopped during pathing or high-density routing, including at `PD_OV_OK`, `CH1_I_LO`, `CH2_PWM_QUAL_N` and `LOOP_LIMITED`. The tscircuit multilayer IJump router and the built-in KRT preset yielded the saved routes. The table records the results of those bounded passes and the specific obstructions checked by hand.

| Area | Observed obstruction | Smallest next layout change to test |
| --- | --- | --- |
| USB-C and PD | Existing fanouts occupy the outward escape from the QFN row. Ground via copper obstructs the direct escape from `U_PD.4` for `PD_SDA`. The USB-C shell and PTHs bound bottom-side CC access. | Stagger the signal and ground vias beside `U_PD` outward, starting at the row through pin 4. Align the CC protection and series resistors with the two CC pads before committing their inner2 escapes. |
| Bridge drivers and interlocks | The routing-difficulty check highlighted the area between `CH2_L_B`, `CH2_C_PWM_VALID` and `CH2_C_DIFF1`. The `CH2_U_PWM_WD.4` ground via candidates hit `CH2_TEC_B` on top or `CH2_DIR_LATCH` on bottom. A via from `CH2_U_DRV_A.9` hit the switch-node land escape on bottom. | Shift the PWM qualifier and watchdog passives away from the inductor and fixed TEC path, then reserve through-via sites for the logic and driver grounds before re-escaping the signals. Keep the gate resistors local to each bridge. |
| Regulator and fan | A new top-side site for `C_FAN_BOOT` intersected GND and logic copper. The hand route for `FAN_TACH_FILT` ran into the `FAN_PWM_RAW` trace on inner2. | Find a clear top-side boot-cap site beside `U_FAN.7` and `U_FAN.8`, then re-escape the fan PWM and tach pair together with space for the two signal vias. |
| Link and protection | A hand route from `R_LOOP_SEND.2` to the link’s `LOOP_OUT` branch hit the GND stitch near `(38.56, -10.48)` and `CH2_PWM` on inner2. The `PD_UV_OK` end near `U_PD_WIN.1` is screened by existing ground copper. | Move `R_LOOP_SEND` toward `D_LOOP_OUT` to give the branch a direct route. Reserve one escape next to `U_PD_WIN.1` by shifting its local ground fanout. |
| Distributed rails | Multiple islands remain on `LOGIC_3V3`, `AUX_5V`, `BIAS_12V`, `VBUS_QUAL` and `GND`. Local signal routes consume via access to inner2 and the ground plane. | Reserve inner2 trunks for the low-current branches before routing crossing signals. Keep inner1 as ground and place the remaining ground stitches while the signal corridors are open. |

These changes are proposed. Their sufficiency and the minimum changes for the other open nets remain unverified.

## Open nets on the PR #97 baseline

Each representative pin belongs to a separate island outside its net’s largest island. The table lists up to five pins per net.

| Net | Islands | Representative pins | Last local search outcome |
| --- | ---: | --- | --- |
| `AUX_5V` | 10 | `CH1_C_I_WINDOW.1`, `CH1_U_SENSE.6`, `CH2_C_I_SENSE.1`, `CH2_U_SENSE.6`, `CH1_C_I_SENSE.1` | via drill to SMT land (20) |
| `AUX_BOOT` | 2 | `U_AUX.7` | no search path (10) |
| `AUX_SW` | 3 | `L_AUX.1`, `U_AUX.8` | via drill to SMT land (14), no search path (4) |
| `BFET_DRV` | 2 | `U_EFUSE.4` | no search path (2) |
| `BIAS_12V` | 7 | `CH1_C_DRV_A.1`, `C_FAN_OUT_2.1`, `CH1_C_DRV_B.1`, `CH2_C_DRV_B.1`, `CH2_U_DRV_B.1` | via drill to SMT land (12), no search path (8) |
| `BIAS_OK` | 2 | `U_RUN_POWER.2` | via drill to SMT land (2) |
| `BUS_OV_OK` | 2 | `U_RUN_VBUS.2` | via drill to SMT land (2) |
| `BUS_OV_REF` | 2 | `U_BUS_OV.5` | via drill to SMT land (2) |
| `CC1` | 3 | `R_CC1_RD.1`, `U_PD.17` | via drill to SMT land (14), copper clearance (6) |
| `CC1_RAW` | 2 | `J_PD.1` | no search path (20) |
| `CC2` | 3 | `R_CC2_RD.1`, `U_PD.16` | no search path (6) |
| `CC2_RAW` | 2 | `J_PD.14` | no search path (20) |
| `CH1_ARM` | 2 | `CH1_U_PERMISSION.1` | no search path (2) |
| `CH1_DIR` | 2 | `R_CH1_DIR_PD.1` | no search path (20) |
| `CH1_DIR_LATCH` | 2 | `CH1_U_POL_A.2` | no search path (10) |
| `CH1_DTA` | 2 | `CH1_U_DRV_A.6` | no search path (2) |
| `CH1_DTB` | 2 | `CH1_U_DRV_B.6` | no search path (20) |
| `CH1_EN` | 3 | `CH1_U_ARM.1`, `R_CH1_EN_PD.1` | no search path (20) |
| `CH1_EN_A` | 2 | `CH1_R_EN_A.2` | via drill to SMT land (20) |
| `CH1_EN_B` | 2 | `CH1_U_DRV_B.7` | via drill to SMT land (20) |
| `CH1_EN_N` | 2 | `CH1_U_REARM.2` | no search path (20) |
| `CH1_FAST_OK` | 2 | `CH1_U_SAFE.1` | no search path (2) |
| `CH1_FAULT_N` | 3 | `D_LINK_CH1B.5`, `J_LINK.12` | no search path (14) |
| `CH1_HBA` | 2 | `CH1_U_DRV_A.2` | no search path (2) |
| `CH1_HBB` | 2 | `CH1_U_DRV_B.2` | no search path (2) |
| `CH1_HOA` | 2 | `CH1_U_DRV_A.3` | no search path (2) |
| `CH1_HOB` | 2 | `CH1_U_DRV_B.3` | no search path (2) |
| `CH1_IN_A` | 3 | `CH1_U_POL_A.4`, `CH1_U_POL_B.2` | no search path (6) |
| `CH1_IN_B` | 2 | `CH1_U_POL_B.4` | via drill to SMT land (18), drill web (2) |
| `CH1_ISENSE` | 2 | `CH1_U_SENSE.5` | no search path (14) |
| `CH1_I_HIGH_OK` | 2 | `CH1_U_WINDOW.7` | no search path (20) |
| `CH1_I_LO` | 4 | `CH1_R_I_DIV_BOT.1`, `CH1_R_I_DIV_MID.2`, `CH1_U_WINDOW.2` | no search path (20) |
| `CH1_I_LOW_OK` | 2 | `CH1_U_WINDOW.1` | no search path (2) |
| `CH1_I_OK` | 2 | `CH1_U_SHORT_OK.4` | no search path (2) |
| `CH1_LOA` | 2 | `CH1_U_DRV_A.10` | via drill to SMT land (2) |
| `CH1_LOB` | 2 | `CH1_U_DRV_B.10` | no search path (20) |
| `CH1_PERMIT` | 2 | `CH1_U_CLAMP.2` | no search path (20) |
| `CH1_PWM` | 3 | `J_LINK.11`, `R_CH1_PWM_PD.1` | no search path (20) |
| `CH1_PWM_CT` | 2 | `CH1_U_PWM_WD.6` | no search path (2) |
| `CH1_PWM_EDGE_OK` | 2 | `CH1_U_PWM_WD.5` | no search path (20) |
| `CH1_PWM_OK` | 2 | `CH1_U_PWM_OR_OFF.1` | no search path (20) |
| `CH1_PWM_OR_OFF` | 2 | `CH1_U_SAFE.2` | via drill to SMT land (2) |
| `CH1_PWM_QUAL` | 2 | `CH1_U_PWM_VALID.4` | no search path (2) |
| `CH1_PWM_QUAL_N` | 2 | `CH1_U_PWM_VALID.2` | no search path (2) |
| `CH1_PWM_QUAL_RC` | 2 | `CH1_C_PWM_QUAL.1` | via drill to SMT land (18), no search path (2) |
| `CH1_REARM` | 2 | `CH1_U_REARM.4` | no search path (20) |
| `CH1_SAFE` | 3 | `CH1_U_REARM.1`, `CH1_U_SAFE.4` | no search path (6) |
| `CH1_TEC_A` | 2 | `CH1_U_MON_A.8` | no search path (20) |
| `CH2_ARM` | 2 | `CH2_U_PERMISSION.1` | no search path (2) |
| `CH2_CLAMP` | 2 | `CH2_Q_CLAMP_B.1` | no search path (20) |
| `CH2_DIR` | 3 | `D_LINK_CH2A.5`, `R_CH2_DIR_PD.1` | no search path (20) |
| `CH2_DTA` | 2 | `CH2_U_DRV_A.6` | no search path (2) |
| `CH2_EN` | 5 | `CH2_U_ARM.1`, `CH2_U_DIR.1`, `CH2_U_EN_N.2`, `R_CH2_EN_PD.1` | no search path (20) |
| `CH2_EN_B` | 3 | `CH2_R_EN_B.2`, `CH2_U_DRV_B.7` | via drill to SMT land (18), no search path (2) |
| `CH2_EN_N` | 3 | `CH2_U_PWM_OR_OFF.2`, `CH2_U_REARM.2` | no search path (6) |
| `CH2_FAULT_N` | 2 | `CH2_Q_FAULT.3` | no search path (20) |
| `CH2_GLB` | 3 | `CH2_R_GL_B.2`, `CH2_R_GL_OFF_B.1` | via drill to SMT land (20) |
| `CH2_HBA` | 2 | `CH2_U_DRV_A.2` | no search path (2) |
| `CH2_HBB` | 2 | `CH2_U_DRV_B.2` | no search path (2) |
| `CH2_HOA` | 2 | `CH2_U_DRV_A.3` | no search path (2) |
| `CH2_HOB` | 2 | `CH2_U_DRV_B.3` | no search path (2) |
| `CH2_IN_A` | 3 | `CH2_U_POL_A.4`, `CH2_U_POL_B.2` | no search path (6) |
| `CH2_IN_B` | 2 | `CH2_U_POL_B.4` | no search path (2) |
| `CH2_I_HI` | 4 | `CH2_R_I_DIV_MID.1`, `CH2_R_I_DIV_TOP.2`, `CH2_U_WINDOW.5` | via drill to SMT land (20) |
| `CH2_I_LO` | 2 | `CH2_R_I_DIV_BOT.1` | no search path (19), via drill to SMT land (1) |
| `CH2_I_OK` | 2 | `CH2_U_SHORT_OK.4` | via drill to SMT land (2) |
| `CH2_LOA` | 2 | `CH2_U_DRV_A.10` | no search path (2) |
| `CH2_PERMIT` | 2 | `CH2_U_CLAMP.2` | no search path (20) |
| `CH2_PWM` | 3 | `D_LINK_CH2B.3`, `R_CH2_PWM_PD.1` | no search path (20) |
| `CH2_PWM_CT` | 2 | `CH2_U_PWM_WD.6` | no search path (2) |
| `CH2_PWM_EDGE_OK` | 3 | `CH2_U_PWM_OK.1`, `CH2_U_PWM_WD.5` | no search path (20) |
| `CH2_PWM_OR_OFF` | 2 | `CH2_U_SAFE.2` | no search path (1), via drill to SMT land (1) |
| `CH2_PWM_QUAL` | 2 | `CH2_U_PWM_VALID.4` | no search path (2) |
| `CH2_PWM_QUAL_N` | 2 | `CH2_U_PWM_VALID.2` | no search path (2) |
| `CH2_PWM_RT` | 2 | `CH2_R_PWM_RT.2` | no search path (20) |
| `CH2_REARM` | 3 | `CH2_R_REARM.1`, `CH2_U_REARM.4` | no search path (20) |
| `CH2_SAFE` | 3 | `CH2_U_REARM.1`, `CH2_U_SAFE.4` | no search path (6) |
| `CH2_SWB` | 2 | `CH2_C_BOOT_B.2` | no search path (20) |
| `DUMP_5V` | 2 | `D_DUMP_BIAS.1` | via drill to SMT land (20) |
| `DUMP_GATE` | 3 | `Q_DUMP.1`, `R_DUMP_HYST.1` | via drill to SMT land (20) |
| `FAN_12V` | 2 | `J_FAN.2` | via drill to SMT land (20) |
| `FAN_BOOT` | 2 | `U_FAN.7` | no search path (2) |
| `FAN_FB` | 3 | `R_FAN_FB_TOP.2`, `U_FAN.5` | no search path (6) |
| `FAN_PG` | 2 | `U_RUN_BIAS.2` | Local pass did not complete all island joins |
| `FAN_PWM` | 2 | `J_LINK.17` | no search path (20) |
| `FAN_SW` | 3 | `L_FAN.1`, `U_FAN.8` | via drill to SMT land (6) |
| `FAN_TACH_FILT` | 2 | `D_FAN_TACH_CLAMP.1` | no search path (20) |
| `FAN_TACH_N` | 2 | `J_LINK.18` | no search path (20) |
| `FAN_VCC` | 2 | `U_FAN.6` | no search path (2) |
| `GND` | 4 | `CH2_C_DIR.2`, `CH2_U_DRV_A.9`, `CH2_U_PWM_WD.4` | Local pass did not complete all island joins |
| `HARD_OK` | 2 | `U_RUN_SHARED.2` | no search path (20) |
| `HB_ACTIVE_OK` | 2 | `U_HB_OK.4` | no search path (2) |
| `HB_CT` | 2 | `U_KEEPALIVE.6` | no search path (2) |
| `HB_EDGE_OK` | 2 | `U_KEEPALIVE.5` | no search path (20) |
| `HB_QUAL_N` | 2 | `U_HB_QUAL.2` | no search path (2) |
| `HB_RC` | 3 | `C_HB_QUAL.1`, `U_HB_INV.2` | no search path (20) |
| `I2C_READY` | 2 | `U_LINK_I2C.5` | no search path (2) |
| `INTERLOCK_OK_N` | 3 | `J_LINK.20`, `Q_LOOP_STATUS.3` | no search path (14) |
| `KEEPALIVE` | 3 | `J_LINK.19`, `U_KEEPALIVE.2` | no search path (20) |
| `LINK_SCL_IN` | 2 | `U_LINK_I2C.3` | no search path (2) |
| `LINK_SDA_IN` | 2 | `U_LINK_I2C.6` | no search path (2) |
| `LOCAL_SCL` | 7 | `CH1_U_MON_A.5`, `CH1_U_MON_B.5`, `CH2_U_MON_A.5`, `R_LOCAL_SCL_PU.2`, `U_AP_SHIFT.3` | no search path (20) |
| `LOCAL_SDA` | 4 | `CH2_U_MON_A.2`, `CH1_U_MON_A.4`, `U_AP_SHIFT.4` | no search path (20) |
| `LOGIC_3V3` | 56 | `CH2_C_ARM.1`, `CH2_C_DIR.1`, `CH1_C_ARM.1`, `CH1_C_CLAMP.1`, `CH1_U_POL_A.5` | no search path (14), via drill to SMT land (6) |
| `LOOP_BACK` | 3 | `J_LINK.7`, `R_LOOP_BACK.1` | no search path (20) |
| `LOOP_LIMITED` | 2 | `JP_THERM_BYPASS.1` | no search path (20) |
| `LOOP_OK` | 3 | `TP_LOOP_OK.1`, `U_KEEPALIVE.3` | no search path (20) |
| `LOOP_OPEN` | 2 | `U_LOOP.2` | no search path (18) |
| `LOOP_OUT` | 2 | `R_LOOP_SEND.2` | no search path (20) |
| `LOOP_RX` | 3 | `Q_THERM.2`, `R_LOOP_BASE_PD.1` | no search path (20) |
| `LOOP_TEST` | 2 | `Q_LOOP_TEST.1` | no search path (14) |
| `PD_1V8` | 2 | `U_PD.12` | no search path (2) |
| `PD_5V` | 3 | `R_PD_SCL_PU.1`, `U_PD.20` | no search path (20) |
| `PD_GATE` | 2 | `Q_PD_IN.4` | no search path (20) |
| `PD_IFB` | 2 | `U_PD.15` | via drill to SMT land (2) |
| `PD_OV_OK` | 2 | `U_PD_WIN.2` | no search path (2) |
| `PD_OV_SENSE` | 2 | `U_PD_OV.4` | via drill to SMT land (14), no search path (6) |
| `PD_PWR_EN` | 2 | `U_PD.23` | no search path (10) |
| `PD_SDA` | 3 | `U_AP_SHIFT.5`, `U_PD.4` | no search path (20) |
| `PD_SHIFT_EN` | 2 | `R_PD_SHIFT.2` | via drill to SMT land (20) |
| `PD_SWITCH_SRC` | 2 | `C_PD_SLEW.2` | via drill to SMT land (20) |
| `PD_UV_OK` | 2 | `U_PD_WIN.1` | via drill to SMT land (2) |
| `PD_UV_SENSE` | 2 | `R_PD_UV_TOP.2` | via drill to SMT land (18), no search path (2) |
| `PD_WINDOW_OK` | 2 | `U_RUN_BIAS.1` | via drill to SMT land (16), no search path (4) |
| `POWER_OK` | 2 | `U_RUN_SHARED.1` | no search path (2) |
| `PWR_SCL` | 2 | `J_LINK.4` | no search path (20) |
| `PWR_SDA` | 2 | `J_LINK.3` | no search path (20) |
| `RUN_UV_OK` | 2 | `U_RUN_VBUS.1` | via drill to SMT land (20) |
| `RUN_UV_SENSE` | 3 | `R_RUN_UV_TOP.2`, `U_RUN_UV.3` | via drill to SMT land (14), no search path (4) |
| `SHARED_OK` | 5 | `TP_SHARED_OK.1`, `CH2_U_DIR.6`, `CH2_U_FAST_OK.1`, `CH2_U_PWM_WD.3` | no search path (20) |
| `VBUS_QUAL` | 7 | `R_BUS_OV_TOP.1`, `CH1_D_A_HIGH.1`, `CH1_D_B_HIGH.1`, `CH2_D_B_HIGH.1`, `R_DUMP_TOP.1` | via drill to SMT land (18), no search path (2) |
