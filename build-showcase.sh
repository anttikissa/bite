#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist dist/examples

step() { printf '==> %s\n' "$*" >&2; }

WFLAGS="--enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue"

# Fast single-target dev build: `./build-showcase.sh --dev todo.root:dist/examples/todo`
if [ "${1:-}" = "--dev" ]; then
  pair="${2:?expected entry:output after --dev}"
  entry="${pair%%:*}"
  base="${pair##*:}"
  step "Building $entry for development"
  blood build "$entry" -o "${base}.wasm" --emit cdylib --target wasm32-unknown-unknown --dev
  exit 0
fi

./build.sh "$@"

step "Checking Bite and all examples"
blood check pkg/bite/ pkg/bite.server/ cli/ server/ examples/todo/ examples/kanban/ examples/editor/ examples/snack/ examples/auth/ examples/bench/ examples/kanban_stats/ examples/orderbook/ examples/outline/ examples/sheet/ examples/datagrid/ examples/collab/ examples/apilab/ examples/logs/ examples/monitor/ examples/sigma/ examples/bite-106/ examples/bite-106/engine/
step "Linting Bite and all examples"
blood lint

step "Building Bite showcase server"
blood build bite_server.main --lto thin -o dist/bite-server
step "Building Snack server"
blood build snack.server.main --lto thin -o dist/examples/snack-server
step "Building Snack bots worker"
blood build snack.bots.main --lto thin -o dist/examples/snack-bots
step "Building Auth server"
blood build auth.server.main --lto thin -o dist/examples/auth-server
step "Building Sigma server"
blood build sigma.server.main --lto thin -o dist/examples/sigma-server
step "Building Sigma bots worker"
blood build sigma.bots.main --lto thin -o dist/examples/sigma-bots

TARGETS="
todo.root:dist/examples/todo
kanban.root:dist/examples/kanban
editor.root:dist/examples/editor
snack.client.main:dist/examples/snack
auth.client.main:dist/examples/auth
bench.root:dist/examples/bench
kanban_stats.root:dist/examples/kanban_stats
orderbook.root:dist/examples/orderbook
outline.root:dist/examples/outline
sheet.root:dist/examples/sheet
datagrid.root:dist/examples/datagrid
collab.root:dist/examples/collab
apilab.root:dist/examples/apilab
logs.root:dist/examples/logs
monitor.root:dist/examples/monitor
sigma.root:dist/examples/sigma
bite106.root:dist/examples/bite-106
bite106_engine.root:dist/examples/bite-106-engine
"

ALL_FILES="dist/bite.js"

for pair in $TARGETS; do
  entry="${pair%%:*}"
  base="${pair##*:}"
  raw="${base}.raw.wasm"
  out="${base}.wasm"
  step "Building $entry for WebAssembly"
  opt=z
  if [ "$entry" = bite106_engine.root ]; then opt=3; fi
  blood build "$entry" -o "$raw" --emit cdylib --target wasm32-unknown-unknown --opt "$opt" --lto full
  if command -v wasm-opt >/dev/null 2>&1; then
    step "Optimizing $out"
    wasm-opt "-O$opt" $WFLAGS --strip-debug --strip-producers --reorder-functions --reorder-locals "$raw" -o "$out"
  else
    cp "$raw" "$out"
  fi
  # Enforce zero WASM imports (freestanding WASM invariant) using pure Blood tool.
  step "Checking imports in $out"
  ./dist/bite --check-wasm "$out"
  ALL_FILES="$ALL_FILES $out"
done

step "Packaging Sigma"
mkdir -p dist/examples/sigma
cp dist/bite.js dist/examples/sigma.wasm examples/sigma/index.html examples/sigma/assets/* \
   examples/sigma/client/*.js examples/sigma/client/*.css dist/examples/sigma/

if command -v brotli >/dev/null 2>&1; then
  step "Compressing built assets with Brotli"
  printf '%s\n' $ALL_FILES | xargs -P 4 -n 1 brotli -q 11 -f -k
fi

step "Measuring download sizes"
for f in $ALL_FILES; do
  raw=$(wc -c < "$f" | tr -d ' ')
  gz=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  name="${f#dist/}"
  if command -v brotli >/dev/null 2>&1; then
    br=$(wc -c < "$f.br" | tr -d ' ')
    printf "%-28s raw=%7s B  gzip=%6s B  brotli=%6s B\n" "$name" "$raw" "$gz" "$br"
  else
    printf "%-28s raw=%7s B  gzip=%6s B\n" "$name" "$raw" "$gz"
  fi
done
