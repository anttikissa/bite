#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH" LC_ALL=C
mkdir -p dist dist/examples

step() { printf '==> %s\n' "$*" >&2; }

# Fast single-target dev build: `./build-showcase.sh --dev todo.root:dist/examples/todo`
if [ "${1:-}" = "--dev" ]; then
  pair="${2:?expected entry:output after --dev}"
  entry="${pair%%:*}"
  base="${pair##*:}"
  ./build-one.sh bite_cli.main dist/bite 1 off cli pkg
  ./dist/bite --write-dispatch .
  step "Building $entry for development"
  blood build "$entry" -o "${base}.wasm" --emit cdylib --target wasm32-unknown-unknown --dev
  exit 0
fi

FULL=0
for arg in "$@"; do
  if [ "$arg" = "--full" ]; then FULL=1; fi
done

./build.sh "$@"

# Connects the marked functions of every app in the workspace. Each Blood build needs these files.
./dist/bite --write-dispatch .

BITE_BLOOD_VERSION=$(blood --version)
BITE_HASH_FILE=$(mktemp)
trap 'rm -f "$BITE_HASH_FILE"' EXIT
find cli pkg server examples size \( -name '*.blood' -o -name '*.blh' \) -type f -exec sha256sum {} + | sort -k 2 > "$BITE_HASH_FILE"
export BITE_BLOOD_VERSION BITE_HASH_FILE

if [ "${BITE_DEPLOY:-0}" != "1" ]; then
  ./build-one.sh check cli pkg server examples size
fi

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
snack.client.root:dist/examples/snack
sigma.root:dist/examples/sigma
bite106.root:dist/examples/bite-106
auth.client.root:dist/examples/auth
sheet.root:dist/examples/sheet
conduit.editor.root:dist/examples/conduit-editor
device.root:dist/examples/device
conduit.article.root:dist/examples/conduit-article
editor.root:dist/examples/editor
conduit.home.root:dist/examples/conduit
kanban.root:dist/examples/kanban
datagrid.root:dist/examples/datagrid
monitor.root:dist/examples/monitor
outline.root:dist/examples/outline
orderbook.root:dist/examples/orderbook
logs.root:dist/examples/logs
apilab.root:dist/examples/apilab
todo.root:dist/examples/todo
apples.root:dist/examples/apples
cart.root:dist/examples/cart
bench.root:dist/examples/bench
collab.root:dist/examples/collab
kanban_stats.root:dist/examples/kanban_stats
bite106_engine.root:dist/examples/bite-106-engine
"

ALL_FILES="dist/bite.js"
WASM_FILES=""

jobs() {
  native="$NATIVE_OPT $NATIVE_LTO"
  echo "snack.server.main dist/examples/snack-server $native examples/snack/package.blood examples/snack/server examples/snack/routes/api examples/snack/common pkg"
  echo "sigma.server.main dist/examples/sigma-server $native examples/sigma/package.blood examples/sigma/server examples/sigma/common pkg"
  echo "auth.server.main dist/examples/auth-server $native examples/auth/package.blood examples/auth/server examples/auth/common pkg"
  echo "bite_server.main dist/server $native server pkg"
  echo "bite_server.checklinks.main dist/cron/bite_server.checklinks.main $native server pkg"
  echo "snack.bots.main dist/examples/snack-bots $native examples/snack/package.blood examples/snack/bots examples/snack/common pkg"
  echo "sigma.bots.main dist/examples/sigma-bots $native examples/sigma/package.blood examples/sigma/bots examples/sigma/common pkg"
  for pair in $TARGETS; do
    entry="${pair%%:*}"
    base="${pair##*:}"
    opt=z
    dir=$(basename "$base")
    case "$entry" in
      snack.client.root) deps="examples/snack/package.blood examples/snack/dist/dispatch examples/snack/client examples/snack/routes examples/snack/common pkg/bite" ;;
      sigma.root) deps="examples/sigma/package.blood examples/sigma/dist/dispatch examples/sigma/client examples/sigma/common pkg/bite" ;;
      auth.client.root) deps="examples/auth/package.blood examples/auth/dist/dispatch examples/auth/client examples/auth/routes examples/auth/common pkg/bite" ;;
      bite106.root) deps="examples/bite-106/package.blood examples/bite-106/dist/dispatch examples/bite-106/client pkg/bite" ;;
      bite106_engine.root) opt=3 deps="examples/bite-106/engine" ;;
      conduit.home.root) deps="examples/conduit/package.blood examples/conduit/dist/dispatch examples/conduit/home examples/conduit/common pkg/bite" ;;
      conduit.article.root) deps="examples/conduit/package.blood examples/conduit/dist/dispatch examples/conduit/article examples/conduit/common pkg/bite" ;;
      conduit.editor.root) deps="examples/conduit/package.blood examples/conduit/dist/dispatch examples/conduit/editor examples/conduit/common pkg/bite" ;;
      *) deps="examples/$dir pkg/bite" ;;
    esac
    echo "$entry $base.wasm $opt $WASM_LTO $deps"
  done
}

for pair in $TARGETS; do
  out="${pair##*:}.wasm"
  ALL_FILES="$ALL_FILES $out"
  WASM_FILES="$WASM_FILES $out"
done

JOBS="${BITE_BUILD_JOBS:-$(nproc 2>/dev/null || echo 4)}"
if [ "$JOBS" -gt 4 ]; then JOBS=4; fi
jobs | xargs -P "$JOBS" -L 1 ./build-one.sh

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
  BR_CACHE="${BITE_BR_CACHE:-dist/.br-cache}"
  mkdir -p "$BR_CACHE"
  printf '%s\n' $ALL_FILES | xargs -P "$JOBS" -n 1 sh -c '
    cache="$1"; f="$2"
    if [ -f "$f.br" ] && [ "$f.br" -nt "$f" ]; then exit 0; fi
    h=$(sha256sum "$f" | awk "{print \$1}")
    cached="$cache/$h.br"
    if [ ! -f "$cached" ]; then
      tmp="$cached.tmp.$$"
      brotli -q 11 -f -c "$f" > "$tmp" && mv -f "$tmp" "$cached"
    fi
    cp -f "$cached" "$f.br" && touch "$f.br"
  ' _ "$BR_CACHE"
fi

if [ "${BITE_DEPLOY:-0}" != "1" ]; then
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
fi
