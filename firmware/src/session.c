#include "session.h"
bool pd_session_tick(pd_session *s, bool ready, uint32_t now) {
  if (!s->ready_previous) s->ready_since = now;
  s->ready_previous = ready;
  return ready && now - s->ready_since >= PD_SESSION_QUALIFY_MS;
}
