#include "profile.h"
#include <stddef.h>
#include <string.h>

#define PROFILE_MAGIC 0x50445031u
#define PROFILE_AUTOSTART 1u
#define PROFILE_TEMP 2u
#define PROFILE_ALLOW_SUBAMBIENT 4u
typedef struct {
  uint32_t magic;
  uint16_t version, voltage_mv, current_ma, flags;
  uint32_t crc;
} pd_profile_v1;
_Static_assert(sizeof(pd_profile_v1) == 16 && offsetof(pd_profile_v1, crc) == 12, "v1 flash record layout");
_Static_assert(sizeof(pd_profile) == 24 && offsetof(pd_profile, crc) == 20, "v2/v3 flash record layout");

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
  *profile = (pd_profile){.magic = PROFILE_MAGIC, .version = 3,
    .voltage_mv = settings->voltage_mv, .current_ma = settings->current_ma,
    .flags = PROFILE_AUTOSTART | (settings->mode == PD_MODE_TEMP ? PROFILE_TEMP : 0u) |
             (settings->allow_subambient ? PROFILE_ALLOW_SUBAMBIENT : 0u),
    .target_centi_c = settings->target_centi_c, .kp_ma_per_c = settings->kp_ma_per_c,
    .ki_ma_per_c_s = settings->ki_ma_per_c_s};
  profile->crc = checksum(profile, offsetof(pd_profile, crc));
}
bool pd_profile_read(const void *record, pd_settings *settings) {
  pd_profile_v1 prefix;
  memcpy(&prefix, record, sizeof prefix);
  if (prefix.magic != PROFILE_MAGIC) return false;
  pd_settings next;
  pd_defaults(&next);
  if (!pd_set(&next, prefix.voltage_mv, prefix.current_ma)) return false;
  if (prefix.version == 1) {
    if (prefix.flags != PROFILE_AUTOSTART ||
        prefix.crc != checksum(&prefix, offsetof(pd_profile_v1, crc))) return false;
  } else if (prefix.version == 2 || prefix.version == 3) {
    pd_profile profile;
    memcpy(&profile, record, sizeof profile);
    unsigned options = PROFILE_TEMP | (profile.version == 3 ? PROFILE_ALLOW_SUBAMBIENT : 0u);
    if ((profile.flags & ~options) != PROFILE_AUTOSTART || profile.reserved ||
        profile.crc != checksum(&profile, offsetof(pd_profile, crc))) return false;
    next.mode = profile.flags & PROFILE_TEMP ? PD_MODE_TEMP : PD_MODE_FIXED;
    next.allow_subambient = (profile.flags & PROFILE_ALLOW_SUBAMBIENT) != 0;
    if (profile.target_centi_c < PD_TARGET_INPUT_MIN_CC) return false;
    next.target_centi_c = profile.target_centi_c;
    if (next.target_centi_c < PD_TARGET_MIN_CC) next.target_centi_c = PD_TARGET_MIN_CC;
    if (next.target_centi_c > PD_TARGET_MAX_CC) {
      if (next.target_centi_c > 12500) return false; /* Former maximum for v2/v3 records. */
      next.target_centi_c = PD_TARGET_MAX_CC;
    }
    next.kp_ma_per_c = profile.kp_ma_per_c;
    next.ki_ma_per_c_s = profile.ki_ma_per_c_s;
  } else return false;
  if (!pd_valid(&next)) return false;
  *settings = next;
  return true;
}
