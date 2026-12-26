#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -z "${BLOOD_WASM_LD:-}" ] && [ -x .tools/bin/wasm-ld ]; then
  export BLOOD_WASM_LD="$PWD/.tools/bin/wasm-ld"
fi
blood build color --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o color.wasm
