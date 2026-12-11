#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "pd_sink.h"

static pd_offer source[PD_OFFER_COUNT], observed, requested;
static unsigned requests;
static bool bus_ok = true;

static bool fake_read_offers(pd_offer offers[PD_OFFER_COUNT]) {
  memcpy(offers, source, sizeof source);
  return bus_ok;
}

static bool fake_request(pd_offer offer) {
  requested = offer;
  ++requests;
  return bus_ok;
}

static bool fake_read_contract(pd_offer *contract) {
  *contract = observed;
  return bus_ok;
}

int main(void) {
  const pd_sink sink = {fake_read_offers, fake_request, fake_read_contract};
  pd_power power = {0};
  source[0] = (pd_offer){5000, 3000};
  source[1] = (pd_offer){9000, 3000};
  source[3] = (pd_offer){15000, 1500};
  observed = (pd_offer){15000, 1250}; /* Startup strap. */
  pd_power_tick(&power, &sink, 0, true, true);
  assert(requests == 1 && requested.mv == 15000 && requested.ma == 1500);
  pd_power_tick(&power, &sink, 50, true, true);
  assert(requests == 1 && power.contract.mv == 0);
  observed = requested;
  pd_power_tick(&power, &sink, 100, true, true);
  assert(power.contract.mv == 15000 && power.contract.ma == 1500);

  pd_power_tick(&power, &sink, 500, true, false);
  assert(requests == 2 && requested.mv == 9000 && power.contract.mv == 0);
  observed = requested;
  pd_power_tick(&power, &sink, 510, true, false);
  assert(power.contract.mv == 9000);

  source[3] = (pd_offer){15000, 3000};
  source[5] = (pd_offer){20000, 2250};
  pd_power_tick(&power, &sink, 1010, false, false);
  assert(requests == 2 && power.contract.mv == 9000); /* No requests under load. */
  pd_power_tick(&power, &sink, 1020, true, false);
  assert(requests == 3 && requested.mv == 20000 && requested.ma == 2250);
  observed = requested;
  pd_power_tick(&power, &sink, 1030, true, false);
  assert(power.contract.mv == 20000);
  observed.ma = 1250;
  pd_power_tick(&power, &sink, 1040, false, false);
  assert(power.contract.mv == 0);

  bus_ok = false;
  pd_power_tick(&power, &sink, 1500, true, false);
  assert(power.contract.mv == 0 && requests == 3);
  bus_ok = true;
  requests = 0;
  power = (pd_power){0};
  source[3] = (pd_offer){15000, 3000};
  source[5] = (pd_offer){20000, 5000};
  observed = source[3];
  pd_power_tick(&power, &sink, 0, true, true);
  assert(requests == 1 && requested.mv == 20000);
  for (uint32_t now = 10; now < 3500; now += 10)
    pd_power_tick(&power, &sink, now, true, true);
  assert(power.contract.mv == 15000 && power.contract.ma == 3000);
  assert(requests == 2 && requested.mv == 15000);
  puts("PD sink tests passed: offer selection, fan eligibility, ties, confirmation, contract loss and I²C errors.");
  return 0;
}
