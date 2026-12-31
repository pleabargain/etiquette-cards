#!/usr/bin/env bash
# Build the etiquette WebAssembly module from Blood source and run its checks.
set -euo pipefail
cd "$(dirname "$0")"

export PATH="$HOME/.blood/bin:$PATH"

# Blood needs Clang and wasm-ld. Use a local wasi-sdk if one is installed.
for dir in "$HOME"/tools/wasi-sdk-*/bin "$HOME"/wasi-sdk-*/bin; do
  if [ -d "$dir" ]; then
    export PATH="$dir:$PATH"
    export BLOOD_CC="$dir/clang"
    export BLOOD_WASM_LD="$dir/wasm-ld"
    break
  fi
done

blood check
blood test --engine vm
blood lint
blood build --target wasm32-unknown-unknown --emit cdylib --opt z -o etiquette.wasm
echo "Built etiquette.wasm ($(wc -c < etiquette.wasm) bytes)"
