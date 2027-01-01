#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
BIN_DIR="${BITE_BIN_DIR:-$HOME/.blood/bin}"
SHARE_DIR="${BITE_SHARE_DIR:-$HOME/.blood/share/bite}"

mkdir -p "$BIN_DIR" "$SHARE_DIR"
TMP_BIN="$BIN_DIR/.bite.tmp.$$"
trap 'rm -f "$TMP_BIN"' EXIT

blood build bite_cli.main --opt 1 --lto off -o "$TMP_BIN"
mv -f "$TMP_BIN" "$BIN_DIR/bite"

copy_atomic() {
  src="$1"
  dst="$2"
  tmp="$dst.tmp.$$"
  cp "$src" "$tmp"
  mv -f "$tmp" "$dst"
}

copy_atomic host/bite.js "$SHARE_DIR/bite.js"
if [ -f host/bite.min.js ]; then
  copy_atomic host/bite.min.js "$SHARE_DIR/bite.min.js"
fi
if [ -f host/bite-web.js ]; then
  copy_atomic host/bite-web.js "$SHARE_DIR/bite-web.js"
fi
if [ -f VERSION ]; then
  copy_atomic VERSION "$SHARE_DIR/VERSION"
fi

echo "Installed bite CLI to $BIN_DIR/bite"
echo "Installed browser bridges to $SHARE_DIR/"
