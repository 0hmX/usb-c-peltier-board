#ifndef GENERAL_PD_SESSION_H
#define GENERAL_PD_SESSION_H
#include <stdbool.h>
#include <stdint.h>
#define PD_SESSION_QUALIFY_MS 1000u
typedef struct {
  bool safety_latched, ready_previous;
  uint32_t ready_since;
} pd_session;
/* Qualify PD continuously before starting the fan readiness windows. */
bool pd_session_tick(pd_session *session, bool ready, uint32_t now, uint16_t qualify_ms);
#endif
