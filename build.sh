#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist dist/examples

step() { printf '==> %s\n' "$*" >&2; }

step "Checking Blood version"
BLOOD_VER=$(blood --version | awk '{print $2}')
BITE_VER=$(tr -d '[:space:]' < VERSION)
case "$BITE_VER" in
  "${BLOOD_VER}".*) ;;
  *)
    echo "error: VERSION ($BITE_VER) must match blood compiler version (${BLOOD_VER}.*)" >&2
    exit 1
    ;;
esac

WFLAGS="--enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue"

# Fast single-target dev build: `./build.sh --dev ex_todo.root:dist/examples/todo`
if [ "${1:-}" = "--dev" ] && [ -n "${2:-}" ]; then
  pair="$2"
  entry="${pair%%:*}"
  base="${pair##*:}"
  step "Building $entry for development"
  blood build "$entry" -o "${base}.wasm" --emit cdylib --target wasm32-unknown-unknown --dev
  exit 0
fi

UNMINIFIED=0
if [ "${1:-}" = "--unminified" ]; then
  UNMINIFIED=1
fi

step "Checking Bite and all examples"
blood check pkg/bite/ pkg/bite.server/ server/ examples/todo/ examples/kanban/ examples/editor/ examples/snack/ examples/auth/ examples/bench/ examples/kanban_stats/ examples/orderbook/ examples/outline/ examples/sheet/ examples/datagrid/ examples/collab/ examples/apilab/ examples/logs/ examples/monitor/ examples/sigma/
step "Linting Bite and all examples"
blood lint

# Pure native Blood CLI/showcase server + standalone full-stack servers (zero JS runtime required).
step "Building Bite server"
blood build bite_server.main --lto full -o dist/bite-server
step "Building Snack server"
blood build ex_snack.server.main --lto full -o dist/examples/snack-server
step "Building Auth server"
blood build ex_auth.server.main --lto full -o dist/examples/auth-server
step "Building Sigma server"
blood build ex_sigma.server.main --lto full -o dist/examples/sigma-server

TARGETS="
ex_todo.root:dist/examples/todo
ex_kanban.root:dist/examples/kanban
ex_editor.root:dist/examples/editor
ex_snack.client.main:dist/examples/snack
ex_auth.client.main:dist/examples/auth
ex_bench.root:dist/examples/bench
ex_kanban_stats.root:dist/examples/kanban_stats
ex_orderbook.root:dist/examples/orderbook
ex_outline.root:dist/examples/outline
ex_sheet.root:dist/examples/sheet
ex_datagrid.root:dist/examples/datagrid
ex_collab.root:dist/examples/collab
ex_apilab.root:dist/examples/apilab
ex_logs.root:dist/examples/logs
ex_monitor.root:dist/examples/monitor
ex_sigma.root:dist/examples/sigma
"

ALL_FILES="dist/bite.js"

for pair in $TARGETS; do
  entry="${pair%%:*}"
  base="${pair##*:}"
  raw="${base}.raw.wasm"
  out="${base}.wasm"
  step "Building $entry for WebAssembly"
  blood build "$entry" -o "$raw" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
  if command -v wasm-opt >/dev/null 2>&1; then
    step "Optimizing $out"
    wasm-opt -Oz $WFLAGS --strip-debug --strip-producers --reorder-functions --reorder-locals "$raw" -o "$out"
  else
    cp "$raw" "$out"
  fi
  # Enforce zero WASM imports (freestanding WASM invariant) using pure Blood tool.
  step "Checking imports in $out"
  ./dist/bite-server --check-wasm "$out"
  ALL_FILES="$ALL_FILES $out"
done

# Prod ships pre-minified host/bite.min.js (zero JS runtime required for users; bun refreshes it when host/bite.js changes).
if [ "$UNMINIFIED" -eq 1 ]; then
  cp host/bite.js dist/bite.js
else
  if [ ! -f host/bite.min.js ] || [ host/bite.js -nt host/bite.min.js ]; then
    if command -v bun >/dev/null 2>&1; then
      step "Minifying host/bite.js"
      bun build host/bite.js --minify --outfile=host/bite.min.js >/dev/null
    elif [ ! -f host/bite.min.js ]; then
      echo "error: host/bite.min.js is missing and bun is not installed" >&2
      exit 1
    fi
  fi
  cp host/bite.min.js dist/bite.js
fi

step "Packaging Sigma"
mkdir -p dist/examples/sigma
cp dist/bite.js dist/examples/sigma.wasm examples/sigma/index.html examples/sigma/assets/* \
   examples/sigma/client/*.js examples/sigma/client/*.css host/styles/tokens.css host/styles/base.css host/styles/Button.css dist/examples/sigma/

if command -v brotli >/dev/null 2>&1; then
  for f in $ALL_FILES; do
    step "Compressing $f with Brotli"
    brotli -q 11 -f -k "$f"
  done
fi

step "Measuring download sizes"
for f in $ALL_FILES; do
  raw=$(wc -c < "$f" | tr -d ' ')
  gz=$(gzip -9 -c "$f" | wc -c | tr -d ' ')
  name="${f#dist/}"
  if command -v brotli >/dev/null 2>&1; then
    br=$(brotli -q 11 -c "$f" | wc -c | tr -d ' ')
    printf "%-28s raw=%7s B  gzip=%6s B  brotli=%6s B\n" "$name" "$raw" "$gz" "$br"
  else
    printf "%-28s raw=%7s B  gzip=%6s B\n" "$name" "$raw" "$gz"
  fi
done
