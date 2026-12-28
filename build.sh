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

blood check pkg/bloodstream/ app/ extra/ \
  examples/todo/ examples/bench/ examples/slack/ examples/monitor/ \
  examples/collab/ examples/sheet/ examples/logs/ examples/kanban/ examples/kanban_stats/ \
  examples/outline/ examples/datagrid/ examples/orderbook/ examples/apilab/

TARGETS="
app.root:dist/app
extra.root:dist/extra
ex_todo.root:dist/examples/todo
ex_bench.root:dist/examples/bench
ex_slack.root:dist/examples/slack
ex_monitor.root:dist/examples/monitor
ex_collab.root:dist/examples/collab
ex_sheet.root:dist/examples/sheet
ex_logs.root:dist/examples/logs
ex_kanban.root:dist/examples/kanban
ex_kanban_stats.root:dist/examples/kanban_stats
ex_outline.root:dist/examples/outline
ex_datagrid.root:dist/examples/datagrid
ex_orderbook.root:dist/examples/orderbook
ex_apilab.root:dist/examples/apilab
"

WFLAGS="--enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue"
ALL_FILES="dist/bs-host.min.js"

for pair in $TARGETS; do
  entry="${pair%%:*}"
  base="${pair##*:}"
  raw="${base}.raw.wasm"
  out="${base}.wasm"
  blood build "$entry" -o "$raw" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
  if command -v wasm-opt >/dev/null 2>&1; then
    wasm-opt -Oz $WFLAGS --strip-debug --strip-producers "$raw" -o "$out"
  else
    cp "$raw" "$out"
  fi
  ALL_FILES="$ALL_FILES $out"
done

if command -v bun >/dev/null 2>&1; then
  bun build host/bs-host.js --minify --outfile=dist/bs-host.min.js >/dev/null
else
  cp host/bs-host.js dist/bs-host.min.js
fi

if command -v brotli >/dev/null 2>&1; then
  brotli -q 11 -f -k $ALL_FILES
fi

for f in $ALL_FILES; do
  raw=$(wc -c < "$f" | tr -d ' ')
  gz=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  name="${f#dist/}"
  if command -v brotli >/dev/null 2>&1; then
    br=$(brotli -q 11 -c "$f" | wc -c | tr -d ' ')
    printf "%-30s raw=%7s B  gzip=%6s B  brotli=%6s B\n" "$name" "$raw" "$gz" "$br"
  else
    printf "%-30s raw=%7s B  gzip=%6s B\n" "$name" "$raw" "$gz"
  fi
done
