#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist dist/examples

step() { printf '==> %s\n' "$*" >&2; }

# Fast single-target dev build: `./build-showcase.sh --dev todo.root:dist/examples/todo`
if [ "${1:-}" = "--dev" ]; then
  pair="${2:?expected entry:output after --dev}"
  entry="${pair%%:*}"
  base="${pair##*:}"
  step "Building $entry for development"
  blood build "$entry" -o "${base}.wasm" --emit cdylib --target wasm32-unknown-unknown --dev
  exit 0
fi

FULL=0
for arg in "$@"; do
  if [ "$arg" = "--full" ]; then FULL=1; fi
done

./build.sh "$@"

./build-one.sh check cli pkg server examples size

if [ "$FULL" -eq 1 ]; then
  NATIVE_OPT=3
  NATIVE_LTO=full
  WASM_LTO=full
else
  NATIVE_OPT=1
  NATIVE_LTO=off
  WASM_LTO=thin
fi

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
conduit.home.root:dist/examples/conduit
conduit.article.root:dist/examples/conduit-article
conduit.editor.root:dist/examples/conduit-editor
device.root:dist/examples/device
bite106.root:dist/examples/bite-106
bite106_engine.root:dist/examples/bite-106-engine
"

ALL_FILES="dist/bite.js"
WASM_FILES=""

jobs() {
  native="$NATIVE_OPT $NATIVE_LTO"
  echo "snack.server.main dist/examples/snack-server $native examples/snack pkg"
  echo "auth.server.main dist/examples/auth-server $native examples/auth pkg"
  echo "sigma.server.main dist/examples/sigma-server $native examples/sigma pkg"
  echo "bite_server.main dist/bite-server $native server pkg"
  echo "snack.bots.main dist/examples/snack-bots $native examples/snack pkg"
  echo "sigma.bots.main dist/examples/sigma-bots $native examples/sigma pkg"
  for pair in $TARGETS; do
    entry="${pair%%:*}"
    base="${pair##*:}"
    opt=z
    dir=$(basename "$base")
    case "$entry" in
      bite106_engine.root) opt=3 dir=bite-106 ;;
      conduit.*) dir=conduit ;;
    esac
    echo "$entry $base.wasm $opt $WASM_LTO examples/$dir pkg/bite"
  done
}

for pair in $TARGETS; do
  out="${pair##*:}.wasm"
  ALL_FILES="$ALL_FILES $out"
  WASM_FILES="$WASM_FILES $out"
done

# Two at a time: the servers come first because they take longest.
jobs | xargs -P 2 -L 1 ./build-one.sh

# Enforce zero WASM imports (freestanding WASM invariant) using pure Blood tool.
step "Checking imports in built WebAssembly modules"
./dist/bite --check-wasm $WASM_FILES

# Remove stale example WASMs if targets were renamed or dropped in a persistent build tree.
for f in dist/examples/*.wasm dist/examples/*.wasm.br; do
  [ -f "$f" ] || continue
  case " $ALL_FILES " in
    *" ${f%.br} "*) ;;
    *) rm -f "$f" ;;
  esac
done

step "Packaging Sigma"
rm -rf dist/examples/sigma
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
