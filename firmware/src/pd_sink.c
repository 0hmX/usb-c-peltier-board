#include "pd_sink.h"
#include <string.h>

#define PD_SCAN_MS 500u

static bool same_offer(pd_offer a, pd_offer b) { return a.mv == b.mv && a.ma == b.ma; }

static pd_offer highest_power(const pd_offer offers[PD_OFFER_COUNT], unsigned rejected, uint16_t min_mv) {
  pd_offer best = {0};
  for (unsigned i = 0; i < PD_OFFER_COUNT; ++i) {
    pd_offer offer = offers[i];
    if ((rejected & (1u << i)) || offer.mv < min_mv || !offer.ma) continue;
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
    *power = (pd_power){.scan_at = now};
    return;
  }

  bool confirmed = power->requested.mv && same_offer(observed, power->requested);
  if (!confirmed && power->contract.mv > 5000) {
    power->requested = (pd_offer){0};
    power->rejected = 0;
    power->scan_at = now;
  }
  power->contract = confirmed || observed.mv == 5000 ? observed : (pd_offer){0};
  if (!can_request || (int32_t)(now - power->scan_at) < 0) return;
  power->scan_at = now + PD_SCAN_MS;

  pd_offer offers[PD_OFFER_COUNT];
  if (!sink->read_offers(offers)) {
    *power = (pd_power){.scan_at = now + PD_SCAN_MS};
    return;
  }
  if (power->retrying || memcmp(offers, power->offers, sizeof offers) != 0) {
    power->retrying = false;
    memcpy(power->offers, offers, sizeof offers);
    power->rejected = 0;
  } else if (power->requested.mv && !confirmed) {
    /* A request has had a full scan interval to be accepted. Try another PDO. */
    for (unsigned i = 0; i < PD_OFFER_COUNT; ++i)
      if (same_offer(offers[i], power->requested)) power->rejected |= 1u << i;
  }
  pd_offer selected = highest_power(offers, power->rejected, fan_needs_voltage ? PD_FAN_MIN_MV : 5001);
  if (!selected.mv && fan_needs_voltage) selected = highest_power(offers, power->rejected, 5001);

  if (!selected.mv) {
    /* Keep recognizing a late contract while leaving a scan between retry rounds. */
    if (!highest_power(offers, 0, 5001).mv) {
      power->requested = (pd_offer){0};
      if (observed.mv != 5000) power->contract = (pd_offer){0};
    } else {
      power->scan_at += PD_SCAN_MS;
    }
    power->retrying = true;
  } else if (!confirmed || !same_offer(selected, power->requested)) {
    power->contract = (pd_offer){0};
    power->requested = sink->request(selected) ? selected : (pd_offer){0};
    if (!power->requested.mv) {
      for (unsigned i = 0; i < PD_OFFER_COUNT; ++i)
        if (same_offer(offers[i], selected)) power->rejected |= 1u << i;
    }
  }
}
