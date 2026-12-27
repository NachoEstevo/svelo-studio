#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${WASI_SDK_PATH:?Set WASI_SDK_PATH to a WASI SDK 35 installation}"
: "${LCMS_PATH:?Set LCMS_PATH to the Little CMS 2.19.1 source root}"
"$WASI_SDK_PATH/bin/clang" -Oz -flto -mexec-model=reactor -DCMS_NO_PTHREADS=1 \
  -I"$LCMS_PATH/include" "$LCMS_PATH"/src/*.c proof.c -o lcms.wasm \
  -Wl,--export=proof,--export=malloc,--strip-all,--max-memory=201326592,-z,stack-size=1048576
chmod 644 lcms.wasm
