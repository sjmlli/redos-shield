#!/usr/bin/env bash
set -e

echo "Building Rust core-engine to WebAssembly..."
cd core-engine
wasm-pack build --target web --out-dir ../web-ui/src/wasm-pkg

echo "Wasm build complete! Output in web-ui/src/wasm-pkg"
