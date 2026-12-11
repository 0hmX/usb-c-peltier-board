#include "pd_sink.h"
#include "hardware/i2c.h"

enum {
  HUSB238_ADDRESS = 0x08, PD_STATUS0 = 0x00, PD_STATUS1 = 0x01,
  SRC_PDO_5V = 0x02, SRC_PDO = 0x08, GO_COMMAND = 0x09,
  PD_ATTACHED = 0x40, PD_RESPONSE_MASK = 0x38, PD_SUCCESS = 0x08,
  PDO_DETECTED = 0x80, PDO_REQUEST = 0x01, HUSB238_TIMEOUT_US = 2000
};

static const uint16_t voltages[PD_OFFER_COUNT] = {5000, 9000, 12000, 15000, 18000, 20000};
static const uint8_t selections[PD_OFFER_COUNT] = {0x10, 0x20, 0x30, 0x80, 0x90, 0xA0};
static const uint16_t currents[16] = {
  500, 700, 1000, 1250, 1500, 1750, 2000, 2250,
  2500, 2750, 3000, 3250, 3500, 4000, 4500, 5000
};

static bool read_reg(uint8_t reg, uint8_t *value) {
  return i2c_write_timeout_us(i2c0, HUSB238_ADDRESS, &reg, 1, true, HUSB238_TIMEOUT_US) == 1 &&
         i2c_read_timeout_us(i2c0, HUSB238_ADDRESS, value, 1, false, HUSB238_TIMEOUT_US) == 1;
}

static bool write_reg(uint8_t reg, uint8_t value) {
  const uint8_t data[] = {reg, value};
  return i2c_write_timeout_us(i2c0, HUSB238_ADDRESS, data, sizeof data, false, HUSB238_TIMEOUT_US) == sizeof data;
}

static bool read_offers(pd_offer offers[PD_OFFER_COUNT]) {
  uint8_t status;
  if (!read_reg(PD_STATUS1, &status)) return false;
  for (unsigned i = 0; i < PD_OFFER_COUNT; ++i) {
    uint8_t value = 0;
    if ((status & PD_ATTACHED) && !read_reg(SRC_PDO_5V + i, &value)) return false;
    offers[i] = value & PDO_DETECTED ? (pd_offer){voltages[i], currents[value & 0x0F]} : (pd_offer){0};
  }
  return true;
}

static bool request_offer(pd_offer offer) {
  for (unsigned i = 0; i < PD_OFFER_COUNT; ++i)
    if (offer.mv == voltages[i]) return write_reg(SRC_PDO, selections[i]) && write_reg(GO_COMMAND, PDO_REQUEST);
  return false;
}

static bool read_contract(pd_offer *contract) {
  *contract = (pd_offer){0};
  uint8_t status, power;
  if (!read_reg(PD_STATUS1, &status)) return false;
  if (!(status & PD_ATTACHED) || (status & PD_RESPONSE_MASK) != PD_SUCCESS) return true;
  if (!read_reg(PD_STATUS0, &power)) return false;
  unsigned voltage = power >> 4;
  if (voltage && voltage <= PD_OFFER_COUNT)
    *contract = (pd_offer){voltages[voltage - 1], currents[power & 0x0F]};
  return true;
}

const pd_sink husb238_sink = {
  .read_offers = read_offers, .request = request_offer, .read_contract = read_contract
};
