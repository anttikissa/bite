#!/usr/bin/env sh
# Builds one program, or skips it when nothing that affects it has changed.
#   ./build-one.sh ENTRY OUT OPT LTO SOURCE_DIR...
#   ./build-one.sh check SOURCE_DIR...    checks and lints the whole workspace
# A stamp in dist/.stamps records the sources, compiler, flags and output of the last good build.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH" LC_ALL=C
step() { printf '==> %s\n' "$*" >&2; }

entry="$1"; shift
if [ "$entry" = check ]; then
  out= opt= lto=
else
  out="$1" opt="$2" lto="$3"; shift 3
fi

shrink=
case "$out" in
  *.wasm) if [ "$lto" = full ] && command -v wasm-opt >/dev/null 2>&1; then shrink=$(wasm-opt --version); fi ;;
esac

if [ -n "${BITE_HASH_FILE:-}" ] && [ -r "$BITE_HASH_FILE" ]; then
  sources=$(awk -v dirs="$*" '
    BEGIN { n = split(dirs, d, " ") }
    {
      p = $2
      for (i = 1; i <= n; i++) {
        if (p == d[i] || index(p, d[i] "/") == 1) { print; break }
      }
    }
  ' "$BITE_HASH_FILE")
else
  sources=$(find "$@" -name '*.blood' -type f -exec sha256sum {} + | sort -k 2)
fi
blood_ver="${BITE_BLOOD_VERSION:-$(blood --version)}"
key=$({
  printf '%s\n' "$blood_ver" "$entry" "$out" "$opt" "$lto" "$shrink" "${BLOOD_CPU:-}" "$sources"
  sha256sum build-one.sh workspace.blood package.lock
} | sha256sum)
stamp="dist/.stamps/$entry"
result() { printf '%s\n' "$key"; if [ -n "$out" ]; then sha256sum "$out"; fi; }

if [ -f "$stamp" ] && { [ -z "$out" ] || [ -f "$out" ]; } && [ "$(cat "$stamp")" = "$(result)" ]; then
  step "Skipping $entry (unchanged)"
  exit 0
fi

mkdir -p dist/.stamps
rm -f "$stamp"
if [ "$entry" = check ]; then
  step "Checking Bite and all examples"
  blood check
  step "Linting Bite and all examples"
  blood lint
elif [ "${out%.wasm}" = "$out" ]; then
  step "Building $entry"
  blood build "$entry" --opt "$opt" --lto "$lto" -o "$out"
else
  step "Building $entry for WebAssembly"
  raw="$out"
  if [ -n "$shrink" ]; then raw="${out%.wasm}.raw.wasm"; fi
  blood build "$entry" -o "$raw" --emit cdylib --target wasm32-unknown-unknown --opt "$opt" --lto "$lto"
  if [ -n "$shrink" ]; then
    step "Optimizing $out"
    wasm-opt "-O$opt" --enable-bulk-memory --enable-simd --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals --enable-multivalue \
      --strip-debug --strip-producers --reorder-functions --reorder-locals "$raw" -o "$out"
  fi
fi
result > "$stamp"
