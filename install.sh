#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
BIN_DIR="${BITE_BIN_DIR:-$HOME/.blood/bin}"
SHARE_DIR="${BITE_SHARE_DIR:-$HOME/.blood/share/bite}"

mkdir -p "$BIN_DIR" "$SHARE_DIR"
blood build bite_server.main -o "$BIN_DIR/bite"
cp host/bite.js "$SHARE_DIR/bite.js"

echo "Installed bite CLI to $BIN_DIR/bite"
echo "Installed browser bridge to $SHARE_DIR/bite.js"
