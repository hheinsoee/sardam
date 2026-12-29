#!/bin/bash
# Spike 0.3: build voxnexus-mt-cli as one self-contained file for Apple Silicon.
# Usage: build-mac.sh <work-dir> <output-dir>
set -euo pipefail
WORK=$1; OUT=$2; TAG=v0.1.3
mkdir -p "$WORK" "$OUT"
[ -d "$WORK/src" ] || git -c http.version=HTTP/1.1 clone -q --depth 1 --branch "$TAG" https://github.com/VoxNexusAI/voxnexus-mt.cpp.git "$WORK/src"
[ -x "$WORK/venv/bin/cmake" ] || { uv venv -q "$WORK/venv"; uv pip install -q --python "$WORK/venv/bin/python" cmake ninja; }
export PATH="$WORK/venv/bin:$PATH"
cmake -S "$WORK/src" -B "$WORK/build" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=14.2 \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_METAL=OFF -DGGML_OPENMP=OFF \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_SERVER=OFF -DLLAMA_OPENSSL=OFF
cmake --build "$WORK/build" --target voxnexus-mt-cli
cp "$WORK/build/bin/voxnexus-mt-cli" "$OUT/"
strip -x "$OUT/voxnexus-mt-cli"; codesign -f -s - "$OUT/voxnexus-mt-cli"
