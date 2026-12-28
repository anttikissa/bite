#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist

blood check pkg/bloodstream/ app/ extra/
blood build app.root -o dist/app.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build extra.root -o dist/extra.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full

WFLAGS="--enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue"
if command -v wasm-opt >/dev/null 2>&1; then
  wasm-opt -Oz $WFLAGS --strip-debug --strip-producers dist/app.raw.wasm -o dist/app.wasm
  wasm-opt -Oz $WFLAGS --strip-debug --strip-producers dist/extra.raw.wasm -o dist/extra.wasm
else
  cp dist/app.raw.wasm dist/app.wasm
  cp dist/extra.raw.wasm dist/extra.wasm
fi

if command -v bun >/dev/null 2>&1; then
  bun build host/bs-host.js --minify --outfile=dist/bs-host.min.js >/dev/null
else
  cp host/bs-host.js dist/bs-host.min.js
fi

if command -v brotli >/dev/null 2>&1; then
  brotli -q 11 -f -k dist/app.wasm dist/extra.wasm dist/bs-host.min.js
fi

for f in dist/bs-host.min.js dist/app.wasm dist/extra.wasm; do
  raw=$(wc -c < "$f" | tr -d ' ')
  gz=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  if command -v brotli >/dev/null 2>&1; then
    br=$(brotli -q 11 -c "$f" | wc -c | tr -d ' ')
    printf "%-18s raw=%6s B  gzip=%6s B  brotli=%6s B\n" "$(basename "$f")" "$raw" "$gz" "$br"
  else
    printf "%-18s raw=%6s B  gzip=%6s B\n" "$(basename "$f")" "$raw" "$gz"
  fi
done
