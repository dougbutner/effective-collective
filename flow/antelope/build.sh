#!/usr/bin/env bash
# Builds the splitter into build/. Needs Antelope CDT 4.1: https://github.com/AntelopeIO/cdt/releases
# CDT=/path/to/cdt-cpp chooses the compiler. ./build.sh test also builds the contracts the tests use
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
"${CDT:-cdt-cpp}" -abigen -Os -contract splitter -o build/splitter.wasm splitter/splitter.cpp
if [ "${1:-}" = test ]; then
   for c in testtoken testnft; do
      "${CDT:-cdt-cpp}" -abigen -O3 -contract "$c" -o "build/$c.wasm" "test/contracts/$c.cpp"
   done
fi
