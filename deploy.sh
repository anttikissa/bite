#!/usr/bin/env bash
# Publishes the Bite site as a fixed release. Live traffic never reads this checkout.
#
#   BITE_HOME=/path ./deploy.sh [COMMIT]        build a commit (default HEAD), test it, switch to it
#   BITE_HOME=/path ./deploy.sh build [COMMIT]  build and test only
#   BITE_HOME=/path ./deploy.sh use RELEASE     switch to a release that is already built
#   BITE_HOME=/path ./deploy.sh rollback        switch back to the release that ran before
#
# BITE_HOME holds releases/, data/ (databases and uploads), and the link "current".
# The service must run: $BITE_HOME/current/start-release.sh $BITE_PORT $BITE_HOME/data
set -euo pipefail

: "${BITE_HOME:?set BITE_HOME to the directory that holds releases/ and data/}"
PORT="${BITE_PORT:-4177}"
STAGE_PORT="${BITE_STAGE_PORT:-4187}"
SERVICE="${BITE_SERVICE:-bite.service}"
KEEP=10
REPO=$(cd "$(dirname "$0")" && pwd -P)
STAGE="$BITE_HOME/staging"
BUILD="$BITE_HOME/build"

step() { printf '==> %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

mkdir -p "$BITE_HOME/releases" "$BITE_HOME/data" "$STAGE"
exec 9>"$BITE_HOME/deploy.lock"
flock -n 9 || die "another deploy is running"

stage_pid=
scratch=
cleanup() {
  if [ -n "$stage_pid" ]; then kill "$stage_pid" 2>/dev/null || true; wait "$stage_pid" 2>/dev/null || true; fi
  if [ -n "$scratch" ]; then rm -rf "$scratch"; fi
}
trap cleanup EXIT

wait_for() { # URL TEXT
  local i
  for i in $(seq 1 60); do
    if curl -fsS --max-time 5 "$1" 2>/dev/null | grep -qF -- "$2"; then return 0; fi
    sleep 0.5
  done
  return 1
}

# Loads the main pages, every asset they name, and each API.
smoke() { # BASE_URL RELEASE
  local base="$1" id="$2" page html url
  for page in / /docs /docs/reference/signal /examples /examples/snack /examples/todo /examples/sigma /todo /snack /conduit /conduit/article/split-by-page /conduit/editor /device /bite-106 /bite-106/ /auth /sigma/; do
    html=$(curl -fsS --max-time 10 "$base$page") || { echo "failed page: $page" >&2; return 1; }
    grep -qF "/r/$id/" <<<"$html" || { echo "page without release assets: $page" >&2; return 1; }
    for url in $(grep -oE "/r/$id/[A-Za-z0-9._/-]+" <<<"$html" | sort -u); do
      [ "$(curl -fsS --max-time 10 -o /dev/null -w '%{size_download}' "$base$url")" -gt 0 ] || { echo "failed asset: $url" >&2; return 1; }
    done
  done
  for url in /api/snack/stats /api/auth/me /api/sigma/stats /sitemap.xml; do
    curl -fsS --max-time 10 -o /dev/null "$base$url" || { echo "failed: $url" >&2; return 1; }
  done
}

# Saves the exact bytes the new server produces as this release's public files.
fill_public() { # BASE_URL RELEASE_DIR
  local base="$1" dir="$2" f path
  local -a paths=(showcase.js bite.js bite-web.js logo.png favicon.ico snack/bridge.js device/bridge.js
    bite-106/bridge.js bite-106/worklet.js bite-106/Synth.css bite-106/engine.wasm
    bite-106/app.webmanifest bite-106/icon-180.png bite-106/icon-192.png bite-106/icon-512.png bite-106/preview.png)
  for f in "$dir"/server/site/cards/*.png; do paths+=("cards/${f##*/}"); done
  for f in "$dir"/server/site/*.css; do paths+=("styles/${f##*/}"); done
  for f in $(sed -n 's/.*style: "\([A-Za-z]*\.css\)".*/\1/p' "$dir/server/site/registry.blood"); do paths+=("styles/$f"); done
  for f in "$dir"/dist/examples/*.wasm; do paths+=("wasm/examples/${f##*/}"); done
  for f in "$dir"/dist/examples/sigma/*.{js,css,svg,ttf,wasm}; do paths+=("sigma/${f##*/}"); done
  for path in "${paths[@]}"; do
    mkdir -p "$dir/public/$(dirname "$path")"
    curl -fsS --max-time 20 -o "$dir/public/$path" "$base/$path" || die "the new server does not serve /$path"
    [ -s "$dir/public/$path" ] || die "empty asset: /$path"
  done
  cp "$dir/public/bite-web.js" "$dir/public/sigma/bite-web.js" # bite.js imports it from its own directory
  find "$dir/public" -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.wasm' \) -print0 |
    xargs -0 -P 4 -n 4 brotli -q 11 -f -k
  find "$dir/public" -name '*.br' -exec touch {} +
}

build_release() { # COMMIT; sets RELEASE
  local commit dir
  commit=$(git -C "$REPO" rev-parse --verify "$1^{commit}")
  RELEASE="$(git -C "$REPO" show "$commit:VERSION" | tr -d '[:space:]')-${commit:0:10}"
  if [ -d "$BITE_HOME/releases/$RELEASE" ]; then step "Release $RELEASE is already built"; return; fi
  dir="$STAGE/$RELEASE"

  step "Syncing $commit into persistent build tree $BUILD"
  if [ ! -d "$BUILD/.git" ]; then
    rm -rf "$BUILD"
    git clone --quiet --no-checkout "$REPO" "$BUILD"
  fi
  git -C "$BUILD" fetch --quiet --force "$REPO" "+HEAD:refs/deploy/head" "+refs/heads/*:refs/remotes/origin/*" "+refs/tags/*:refs/tags/*"
  if ! git -C "$BUILD" cat-file -e "$commit^{commit}" 2>/dev/null; then
    git -C "$BUILD" fetch --quiet --upload-pack="git -c uploadpack.allowAnySHA1InWant=true upload-pack" "$REPO" "$commit"
  fi
  git -C "$BUILD" checkout --quiet --force --detach "$commit"
  git -C "$BUILD" clean -fdq -e dist
  step "Building $RELEASE in $BUILD"
  (cd "$BUILD" && ./build-showcase.sh)
  step "Snapshotting $RELEASE to $dir"
  rm -rf "$dir"
  mkdir -p "$dir"
  tar -C "$BUILD" --exclude=.git --exclude='dist/examples/*.raw.wasm' -cf - . | tar -C "$dir" -xf -

  step "Starting $RELEASE on port $STAGE_PORT with scratch data"
  scratch=$(mktemp -d "$STAGE/data.XXXXXX")
  "$dir/start-release.sh" "$STAGE_PORT" "$scratch" >"$dir/stage.log" 2>&1 9>&- &
  stage_pid=$!
  wait_for "http://127.0.0.1:$STAGE_PORT/" "/r/$RELEASE/" || { tail -20 "$dir/stage.log" >&2; die "$RELEASE did not start"; }
  wait_for "http://127.0.0.1:$STAGE_PORT/sigma/" "/r/$RELEASE/" || die "Sigma did not start"
  step "Saving public files of $RELEASE"
  fill_public "http://127.0.0.1:$STAGE_PORT" "$dir"
  step "Testing $RELEASE on port $STAGE_PORT"
  smoke "http://127.0.0.1:$STAGE_PORT" "$RELEASE" || die "$RELEASE failed its test; live site unchanged"
  cleanup
  stage_pid=
  scratch=
  mv "$dir" "$BITE_HOME/releases/$RELEASE"
  step "Built $RELEASE"
}

point() { # LINK RELEASE
  ln -sfn "releases/$2" "$BITE_HOME/$1.next"
  mv -Tf "$BITE_HOME/$1.next" "$BITE_HOME/$1"
}

restart_and_test() { # RELEASE
  step "Restarting $SERVICE on $1"
  systemctl restart "$SERVICE" || return 1
  wait_for "http://127.0.0.1:$PORT/" "/r/$1/" && wait_for "http://127.0.0.1:$PORT/sigma/" "/r/$1/" &&
    smoke "http://127.0.0.1:$PORT" "$1"
}

use_release() { # RELEASE
  local old=
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] && [ -d "$BITE_HOME/releases/$1" ] || die "no such release: $1"
  if [ -L "$BITE_HOME/current" ]; then old=$(basename "$(readlink "$BITE_HOME/current")"); fi
  step "Switching from ${old:-nothing} to $1"
  point current "$1"
  if ! restart_and_test "$1"; then
    if [ -z "$old" ] || [ "$old" = "$1" ]; then die "$1 failed its live test"; fi
    step "$1 failed; switching back to $old"
    point current "$old"
    restart_and_test "$old" || die "$1 failed, and $old did not come back"
    die "$1 failed its live test; $old is live again"
  fi
  if [ -n "$old" ] && [ "$old" != "$1" ]; then point previous "$old"; fi
  step "$1 is live"
}

# Older releases stay so that open tabs can still load their files.
prune() {
  local id n=0
  while read -r id; do
    n=$((n + 1))
    if [ "$n" -le "$KEEP" ]; then continue; fi
    if [ "releases/$id" = "$(readlink "$BITE_HOME/current")" ] || [ "releases/$id" = "$(readlink "$BITE_HOME/previous" || true)" ]; then continue; fi
    step "Removing old release $id"
    rm -rf "${BITE_HOME:?}/releases/$id"
  done < <(ls -1t "$BITE_HOME/releases")
}

case "${1:-}" in
  build) build_release "${2:-HEAD}" ;;
  use) use_release "${2:?usage: deploy.sh use RELEASE}" ;;
  rollback)
    [ -L "$BITE_HOME/previous" ] || die "no previous release"
    use_release "$(basename "$(readlink "$BITE_HOME/previous")")" ;;
  *) build_release "${1:-HEAD}"; use_release "$RELEASE"; prune ;;
esac
