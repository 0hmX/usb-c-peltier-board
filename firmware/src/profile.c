#include "profile.h"
#include <stddef.h>
#include <string.h>

#define PROFILE_MAGIC 0x50445031u
#define PROFILE_PRESENT 1u
#define PROFILE_TEMP 2u
#define PROFILE_ALLOW_SUBAMBIENT 4u
#define PROFILE_LIMITS_UNLOCKED 8u
#define PROFILE_CORE0_STALL_DISABLED 16u
#define PROFILE_HEAT 32u
typedef struct {
  uint32_t magic;
  uint16_t version, voltage_mv, current_ma, flags;
  uint32_t crc;
} pd_profile_v1;
typedef struct {
  uint32_t magic;
  uint16_t version, voltage_mv, current_ma, flags;
  int16_t target_centi_c;
  uint16_t kp_ma_per_c, ki_ma_per_c_s, reserved;
  uint32_t crc;
} pd_profile_v3;
_Static_assert(sizeof(pd_profile_v1) == 16 && offsetof(pd_profile_v1, crc) == 12, "v1 flash record layout");
_Static_assert(sizeof(pd_profile_v3) == 24 && offsetof(pd_profile_v3, crc) == 20, "v2/v3 flash record layout");
_Static_assert(sizeof(pd_profile) == 96 && offsetof(pd_profile, limits) == 20 &&
               offsetof(pd_profile, runtime) == 68 && offsetof(pd_profile, crc) == 92, "v5–v7 flash record layout");

static uint32_t checksum(const void *record, size_t length) {
  uint32_t crc = 0xFFFFFFFFu;
  const uint8_t *bytes = record;
  for (size_t i = 0; i < length; ++i) {
    crc ^= bytes[i];
    for (unsigned bit = 0; bit < 8; ++bit) crc = (crc >> 1) ^ ((crc & 1u) ? 0xEDB88320u : 0);
  }
  return ~crc;
}
void pd_profile_make(pd_profile *profile, const pd_settings *settings) {
  *profile = (pd_profile){.magic = PROFILE_MAGIC, .version = 7,
    .voltage_mv = settings->voltage_mv, .current_ma = settings->current_ma,
    .flags = PROFILE_PRESENT | (settings->mode == PD_MODE_TEMP ? PROFILE_TEMP : 0u) |
             (settings->limits_unlocked ? PROFILE_LIMITS_UNLOCKED : 0u) |
             (settings->core0_stall_disabled ? PROFILE_CORE0_STALL_DISABLED : 0u) |
             (settings->polarity == PD_POLARITY_HEAT ? PROFILE_HEAT : 0u),
    .target_centi_c = settings->target_centi_c, .kp_ma_per_c = settings->kp_ma_per_c,
    .ki_ma_per_c_s = settings->ki_ma_per_c_s, .kd_ma_s_per_c = settings->kd_ma_s_per_c,
    .limits = settings->limits, .runtime = settings->runtime};
  profile->crc = checksum(profile, offsetof(pd_profile, crc));
}
bool pd_profile_read(const void *record, pd_settings *settings) {
  pd_profile_v1 prefix;
  memcpy(&prefix, record, sizeof prefix);
  if (prefix.magic != PROFILE_MAGIC) return false;
  pd_settings next;
  pd_defaults(&next);
  if (prefix.version < 5 && !pd_set(&next, prefix.voltage_mv, prefix.current_ma)) return false;
  if (prefix.version == 1) {
    if (prefix.flags != PROFILE_PRESENT ||
        prefix.crc != checksum(&prefix, offsetof(pd_profile_v1, crc))) return false;
  } else if (prefix.version == 2 || prefix.version == 3) {
    pd_profile_v3 profile;
    memcpy(&profile, record, sizeof profile);
    unsigned options = PROFILE_TEMP | (profile.version == 3 ? PROFILE_ALLOW_SUBAMBIENT : 0u);
    if ((profile.flags & ~options) != PROFILE_PRESENT || profile.reserved ||
        profile.crc != checksum(&profile, offsetof(pd_profile_v3, crc))) return false;
    next.mode = profile.flags & PROFILE_TEMP ? PD_MODE_TEMP : PD_MODE_FIXED;
    /* Preserve the original v2/v3 validation before migrating the target. */
    if (profile.target_centi_c < PD_PROBE_MIN_CC || profile.target_centi_c > 12500) return false;
    next.target_centi_c = pd_clamp_target(&next.limits, profile.target_centi_c);
    next.kp_ma_per_c = profile.kp_ma_per_c;
    next.ki_ma_per_c_s = profile.ki_ma_per_c_s;
  } else if (prefix.version >= 4 && prefix.version <= 7) {
    pd_profile profile;
    size_t crc_offset = prefix.version == 4 ? offsetof(pd_profile, runtime) : offsetof(pd_profile, crc);
    uint32_t crc;
    memcpy(&crc, (const uint8_t *)record + crc_offset, sizeof crc);
    if (crc != checksum(record, crc_offset)) return false;
    memcpy(&profile, record, crc_offset);
    unsigned options = PROFILE_TEMP | PROFILE_LIMITS_UNLOCKED;
    if (prefix.version >= 5) options |= PROFILE_CORE0_STALL_DISABLED;
    if (prefix.version == 7) {
      options |= PROFILE_HEAT;
      next.polarity = profile.flags & PROFILE_HEAT ? PD_POLARITY_HEAT : PD_POLARITY_COOL;
      next.kd_ma_s_per_c = profile.kd_ma_s_per_c;
    } else if (profile.kd_ma_s_per_c) return false;
    if ((profile.flags & ~options) != PROFILE_PRESENT) return false;
    if (prefix.version >= 5) next.runtime = profile.runtime;
    if (prefix.version == 5) {
      /* Older records stored a fixed input current and efficiency. Ignore the fixed
       * current and migrate user-set reserves, efficiency and PD windows. */
      next.runtime.margin_pct = profile.runtime.reserved_budget == 85u ? 12u :
                                (uint16_t)(100u - profile.runtime.reserved_budget);
      next.runtime.reserved_budget = 0;
      if (next.runtime.reserve_mw == 6000u) next.runtime.reserve_mw = 3000u;
      if (next.runtime.pd_min_mv == 18000u && next.runtime.pd_max_mv == 22000u)
        next.runtime.pd_min_mv = 4500u;
      if (next.runtime.slew_ma_per_s == 100u) next.runtime.slew_ma_per_s = PD_DEFAULT_SLEW_MA_PER_S;
      next.runtime.checks |= PD_CHECK_BIT(PD_CHECK_FAN_VOLTAGE);
    }
    next.core0_stall_disabled = (profile.flags & PROFILE_CORE0_STALL_DISABLED) != 0;
    next.voltage_mv = profile.voltage_mv;
    next.current_ma = profile.current_ma;
    next.mode = profile.flags & PROFILE_TEMP ? PD_MODE_TEMP : PD_MODE_FIXED;
    next.limits_unlocked = (profile.flags & PROFILE_LIMITS_UNLOCKED) != 0;
    next.limits = profile.limits;
    /* Ignore settings tied to hardware and startup features that were removed. */
    next.limits.reserved_cold = 0;
    memset(next.limits.reserved, 0, sizeof next.limits.reserved);
    next.runtime.reserved = 0;
    next.runtime.checks &= PD_PROFILE_CHECK_MASK;
    next.target_centi_c = profile.target_centi_c;
    next.kp_ma_per_c = profile.kp_ma_per_c;
    next.ki_ma_per_c_s = profile.ki_ma_per_c_s;
  } else return false;
  if (prefix.version < 5 && !pd_gains_in_band(next.kp_ma_per_c, next.ki_ma_per_c_s, next.kd_ma_s_per_c)) return false;
  if (!pd_valid(&next)) return false;
  *settings = next;
  return true;
}
