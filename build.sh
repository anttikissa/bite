#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist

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

if [ "${1:-}" = "--dev" ]; then exec ./build-showcase.sh "$@"; fi

UNMINIFIED=0
FULL=0
for arg in "$@"; do
  case "$arg" in
    --unminified) UNMINIFIED=1 ;;
    --full) FULL=1 ;;
  esac
done

step "Building Bite CLI"
if [ "$FULL" -eq 1 ]; then
  blood build bite_cli.main --opt 3 --lto full -o dist/bite
else
  blood build bite_cli.main --opt 1 --lto off -o dist/bite
fi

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
