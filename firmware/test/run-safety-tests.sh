#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# main.c includes SDK headers normally. The native test supplies the SDK API
# declarations and doubles before including main.c.
sdk_headers=build/native/sdk-headers
mkdir -p "$sdk_headers/pico" "$sdk_headers/hardware/structs"
for header in pico/stdlib.h pico/bootrom.h pico/flash.h pico/multicore.h hardware/adc.h hardware/i2c.h \
    hardware/flash.h hardware/watchdog.h hardware/structs/adc.h \
    hardware/structs/watchdog.h hardware/sync.h tusb.h; do
  touch "$sdk_headers/$header"
done
"${CC:-cc}" -std=c11 -Wall -Wextra -Werror -Iinclude -I"$sdk_headers" \
  src/policy.c src/command.c src/profile.c src/session.c src/temperature.c src/thermal_control.c \
  test/safety_test.c -o build/native/safety-test
build/native/safety-test
