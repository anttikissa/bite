#!/usr/bin/env sh
set -eu

export PATH="$HOME/.blood/bin:$PATH"
BIN_DIR="${BITE_BIN_DIR:-$HOME/.blood/bin}"
SHARE_DIR="${BITE_SHARE_DIR:-$HOME/.blood/share/bite}"

mkdir -p "$BIN_DIR" "$SHARE_DIR"
blood build bite_server.main -o "$BIN_DIR/bite"
cp host/bite.js "$SHARE_DIR/bite.js"
if [ -f host/bite.min.js ]; then
  cp host/bite.min.js "$SHARE_DIR/bite.min.js"
fi
if [ -f host/bite-web.js ]; then
  cp host/bite-web.js "$SHARE_DIR/bite-web.js"
fi
if [ -f host/bite-audio-worklet.js ]; then
  cp host/bite-audio-worklet.js "$SHARE_DIR/bite-audio-worklet.js"
fi

echo "Installed bite CLI to $BIN_DIR/bite"
echo "Installed browser bridges to $SHARE_DIR/"
