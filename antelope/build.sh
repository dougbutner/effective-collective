#!/usr/bin/env bash
# Builds every contract into build/. Needs Antelope CDT 4.1: https://github.com/AntelopeIO/cdt/releases
# Usage: ./build.sh [contract ...]
#   CDT=/path/to/cdt-cpp   compiler to use
#   CDT_FLAGS='-DEC_MINTS=0'   settings from common/config.hpp
#   OUT=dir   output folder
set -euo pipefail
cd "$(dirname "$0")"
CDT=${CDT:-cdt-cpp}
OUT=${OUT:-build}
mkdir -p "$OUT"
[ $# -gt 0 ] || set -- sumtoken verify projects community garden
for c in "$@"; do
   echo "Building $c"
   # shellcheck disable=SC2086
   "$CDT" -abigen -O3 -contract "$c" ${CDT_FLAGS:-} -o "$OUT/$c.wasm" "$c/$c.cpp"
done
