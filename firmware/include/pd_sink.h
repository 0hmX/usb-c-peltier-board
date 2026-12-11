#ifndef GENERAL_PD_SINK_H
#define GENERAL_PD_SINK_H
#include <stdbool.h>
#include <stdint.h>

enum { PD_OFFER_COUNT = 6, PD_FAN_MIN_MV = 13000 };
typedef struct { uint16_t mv, ma; } pd_offer;
typedef struct {
  bool (*read_offers)(pd_offer offers[PD_OFFER_COUNT]);
  bool (*request)(pd_offer offer);
  bool (*read_contract)(pd_offer *contract);
} pd_sink;

extern const pd_sink husb238_sink;

typedef struct {
  pd_offer contract, requested, offers[PD_OFFER_COUNT];
  unsigned rejected;
  bool retrying;
  uint32_t scan_at;
} pd_power;
void pd_power_tick(pd_power *power, const pd_sink *sink, uint32_t now,
                   bool can_request, bool fan_needs_voltage);
#endif
