#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist dist/examples

BLOOD_VER=$(blood --version | awk '{print $2}')
PKG_VER=$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync("package.json","utf8")).version)')
if [ "$BLOOD_VER" != "$PKG_VER" ]; then
  echo "error: package.json version ($PKG_VER) does not match blood compiler version ($BLOOD_VER)" >&2
  exit 1
fi

blood check pkg/bloodstream/ app/ extra/ examples/todo/ examples/bench/ examples/slack/ examples/monitor/

blood build app.root -o dist/app.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build extra.root -o dist/extra.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build ex_todo.root -o dist/examples/todo.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build ex_bench.root -o dist/examples/bench.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build ex_slack.root -o dist/examples/slack.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
blood build ex_monitor.root -o dist/examples/monitor.raw.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full

WFLAGS="--enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue"
for pair in \
  "dist/app.raw.wasm:dist/app.wasm" \
  "dist/extra.raw.wasm:dist/extra.wasm" \
  "dist/examples/todo.raw.wasm:dist/examples/todo.wasm" \
  "dist/examples/bench.raw.wasm:dist/examples/bench.wasm" \
  "dist/examples/slack.raw.wasm:dist/examples/slack.wasm" \
  "dist/examples/monitor.raw.wasm:dist/examples/monitor.wasm"
do
  src="${pair%%:*}"
  dst="${pair##*:}"
  if command -v wasm-opt >/dev/null 2>&1; then
    wasm-opt -Oz $WFLAGS --strip-debug --strip-producers "$src" -o "$dst"
  else
    cp "$src" "$dst"
  fi
done

if command -v bun >/dev/null 2>&1; then
  bun build host/bs-host.js --minify --outfile=dist/bs-host.min.js >/dev/null
else
  cp host/bs-host.js dist/bs-host.min.js
fi

ALL_FILES="dist/bs-host.min.js dist/app.wasm dist/extra.wasm dist/examples/todo.wasm dist/examples/bench.wasm dist/examples/slack.wasm dist/examples/monitor.wasm"
if command -v brotli >/dev/null 2>&1; then
  brotli -q 11 -f -k $ALL_FILES
fi

for f in $ALL_FILES; do
  raw=$(wc -c < "$f" | tr -d ' ')
  gz=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  name="${f#dist/}"
  if command -v brotli >/dev/null 2>&1; then
    br=$(brotli -q 11 -c "$f" | wc -c | tr -d ' ')
    printf "%-24s raw=%6s B  gzip=%6s B  brotli=%6s B\n" "$name" "$raw" "$gz" "$br"
  else
    printf "%-24s raw=%6s B  gzip=%6s B\n" "$name" "$raw" "$gz"
  fi
done
