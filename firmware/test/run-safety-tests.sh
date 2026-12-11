#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# main.c includes SDK headers normally. The native test supplies the SDK API
# declarations and doubles before including main.c.
sdk_headers=build/native/sdk-headers
mkdir -p "$sdk_headers/pico" "$sdk_headers/hardware/structs"
for header in pico/stdlib.h pico/bootrom.h pico/flash.h pico/multicore.h hardware/adc.h hardware/i2c.h \
    hardware/flash.h hardware/watchdog.h hardware/structs/adc.h \
    hardware/sync.h tusb.h; do
  touch "$sdk_headers/$header"
done
compile_and_run() {
  name=$1
  shift
  "${CC:-cc}" -std=c11 -Wall -Wextra -Werror -Iinclude -I"$sdk_headers" \
    "$@" -o "build/native/$name"
  "build/native/$name"
}
compile_and_run policy-test src/policy.c src/command.c test/policy_test.c
compile_and_run profile-session-test src/policy.c src/profile.c src/session.c test/profile_session_test.c
compile_and_run temperature-test src/temperature.c test/temperature_test.c
compile_and_run thermal-control-test src/policy.c src/thermal_control.c test/thermal_control_test.c
compile_and_run pd-sink-test src/pd_sink.c test/pd_sink_test.c
compile_and_run safety-test src/policy.c src/command.c src/profile.c src/session.c \
  src/temperature.c src/thermal_control.c src/pd_sink.c test/safety_test.c
