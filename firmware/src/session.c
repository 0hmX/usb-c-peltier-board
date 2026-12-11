#include "session.h"
bool pd_session_tick(pd_session *s, bool ready, uint32_t now, uint16_t qualify_ms) {
  if (!s->ready_previous) s->ready_since = now;
  s->ready_previous = ready;
  return ready && now - s->ready_since >= qualify_ms;
}
