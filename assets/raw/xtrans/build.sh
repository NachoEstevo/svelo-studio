#!/bin/sh
# Emscripten 4.0.23. Builds the optional worker module from the local source.
set -eu
cd "$(dirname "$0")"
here=$(pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo '627928088300ecde6ca91ffd202e189203f04ad61ad12f0fe9dc57b9a7a0fb3c  libraw-0.22.2.tar.gz' | shasum -a 256 -c -
tar -xf libraw-0.22.2.tar.gz -C "$work"
cd "$work/LibRaw-0.22.2"
patch -l -p1 < "$here/xtrans.patch"
tr -d '\r' < src/decoders/fuji_compressed.cpp > normalized.cpp
mv normalized.cpp src/decoders/fuji_compressed.cpp
patch -p1 < "$here/fuji.patch"
cp "$here/decoder.cpp" .
mkdir obj
sed -n '/^lib_libraw_a_SOURCES =/,/^$/p' Makefile.am | grep -o 'src/[^ ]*\.cpp' > sources
echo decoder.cpp >> sources
xargs -P "${JOBS:-6}" -n1 sh -c '
  em++ -c "$0" -O3 -msimd128 -fwasm-exceptions -DLIBRAW_NOTHREADS -I. -w -o "obj/$(basename "$0").o"
' < sources
em++ -O3 -msimd128 -fwasm-exceptions obj/*.o -sMODULARIZE=1 -sEXPORT_ES6=1 \
  -sALLOW_MEMORY_GROWTH=1 -sFILESYSTEM=0 -sENVIRONMENT=worker \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPU16 -o decoder.js
chmod 644 decoder.wasm
cp decoder.js decoder.wasm "$here/"
chmod 644 "$here/decoder.wasm"
