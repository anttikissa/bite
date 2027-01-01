#!/usr/bin/env sh
# Fails when the Hello World download (WASM + browser bridge, Brotli) reaches 50 KB.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
LIMIT=50000
for tool in wasm-opt brotli; do
  command -v "$tool" >/dev/null 2>&1 || { echo "error: $tool is required" >&2; exit 1; }
done
mkdir -p dist
[ -x dist/bite ] || ./build-one.sh bite_cli.main dist/bite 1 off cli pkg
./dist/bite --write-dispatch size/hello
echo "==> Building Hello World" >&2
blood build hello.root -o dist/hello.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
wasm-opt -Oz --enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue --strip-debug --strip-producers --reorder-functions --reorder-locals dist/hello.raw.wasm -o dist/hello.wasm
wasm=$(brotli -q 11 -c dist/hello.wasm | wc -c)
js=$(brotli -q 11 -c host/bite.min.js | wc -c)
total=$((wasm + js))
echo "Hello World: $total B Brotli (WASM $wasm + JS $js), limit $LIMIT B"
[ "$total" -lt "$LIMIT" ] || { echo "error: Hello World is over the limit" >&2; exit 1; }
