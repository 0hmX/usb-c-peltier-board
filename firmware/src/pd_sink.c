#include "pd_sink.h"

#define PD_SCAN_MS 500u

static bool same_offer(pd_offer a, pd_offer b) { return a.mv == b.mv && a.ma == b.ma; }

static pd_offer highest_power(const pd_offer offers[PD_OFFER_COUNT], uint16_t min_mv) {
  pd_offer best = {0};
  for (unsigned i = 0; i < PD_OFFER_COUNT; ++i) {
    pd_offer offer = offers[i];
    if (offer.mv < min_mv || !offer.ma) continue;
    uint32_t power = (uint32_t)offer.mv * offer.ma;
    uint32_t best_power = (uint32_t)best.mv * best.ma;
    if (power > best_power || (power == best_power && offer.mv > best.mv)) best = offer;
  }
  return best;
}

void pd_power_tick(pd_power *power, const pd_sink *sink, uint32_t now,
                   bool can_request, bool fan_needs_voltage) {
  pd_offer observed;
  if (!sink->read_contract(&observed)) {
    power->contract = power->requested = (pd_offer){0};
    return;
  }

  bool confirmed = power->requested.mv && same_offer(observed, power->requested);
  if (!confirmed && power->contract.mv > 5000) {
    power->requested = (pd_offer){0};
    power->scan_at = now;
  }
  power->contract = confirmed || observed.mv == 5000 ? observed : (pd_offer){0};
  if (!can_request || (int32_t)(now - power->scan_at) < 0) return;
  power->scan_at = now + PD_SCAN_MS;

  pd_offer offers[PD_OFFER_COUNT];
  if (!sink->read_offers(offers)) {
    power->contract = power->requested = (pd_offer){0};
    return;
  }
  pd_offer selected = highest_power(offers, fan_needs_voltage ? PD_FAN_MIN_MV : 5001);
  if (!selected.mv && fan_needs_voltage) selected = highest_power(offers, 5001);

  if (!selected.mv) {
    power->requested = (pd_offer){0};
    if (observed.mv != 5000) power->contract = (pd_offer){0};
  } else if (!confirmed || !same_offer(selected, power->requested)) {
    power->contract = (pd_offer){0};
    power->requested = sink->request(selected) ? selected : (pd_offer){0};
  }
}
