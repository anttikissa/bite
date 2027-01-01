#!/usr/bin/env sh
# Starts the release this script belongs to: start-release.sh PORT DATA_DIR
# The release directory is resolved once, so a later switch cannot change a running server.
set -eu
port="${1:?usage: start-release.sh PORT DATA_DIR}"
data="${2:?usage: start-release.sh PORT DATA_DIR}"
release=$(cd "$(dirname "$0")" && pwd -P)
export SITE_ALERTS_FILE="$data/alerts.log" # broken links from the nightly check; deploy.sh reads it
exec "$release/dist/bite" serve --port "$port" --root "$release" -- --data-dir "$data" \
  --release "${release##*/}" --releases-dir "${release%/*}"
