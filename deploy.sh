#!/usr/bin/env bash
# Publishes the Bite site as a fixed release. Live traffic never reads this checkout.
#
#   BITE_HOME=/path ./deploy.sh [COMMIT]        build a commit (default HEAD), test it, switch to it
#   BITE_HOME=/path ./deploy.sh site [COMMIT]   update website pages and styles on the current release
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
BR_CACHE="$BITE_HOME/br-cache"

step() { printf '==> %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

mkdir -p "$BITE_HOME/releases" "$BITE_HOME/data" "$STAGE" "$BR_CACHE"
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
  for i in $(seq 1 300); do
    if curl -fsS --max-time 5 "$1" 2>/dev/null | grep -qF -- "$2"; then return 0; fi
    sleep 0.1
  done
  return 1
}

# Loads the main pages, every unique asset they name, and each API.
smoke() { # BASE_URL RELEASE
  local base="$1" id="$2" tmp rc=0
  tmp=$(mktemp -d)
  local -a pages=(/ /docs /docs/reference/signal /examples /examples/snack /examples/todo /examples/sigma
    /todo /snack /conduit /conduit/article/split-by-page /conduit/editor /device /bite-106 /bite-106/ /auth /sigma/)
  local -a apis=(/api/snack/stats /api/auth/me /api/sigma/stats /sitemap.xml)

  printf '%s\n' "${pages[@]}" | xargs -P 8 -n 1 bash -c '
    base="$1"; id="$2"; tmp="$3"; page="$4"
    html=$(curl -fsS --max-time 10 "$base$page") || { echo "failed page: $page" >&2; exit 1; }
    grep -qF "/r/$id/" <<<"$html" || { echo "page without release assets: $page" >&2; exit 1; }
    grep -oE "/r/$id/[A-Za-z0-9._/-]+" <<<"$html" > "$tmp/assets.$$.$(printf "%s" "$page" | tr / _)" || true
  ' _ "$base" "$id" "$tmp" || rc=1

  if [ "$rc" -eq 0 ]; then
    sort -u "$tmp"/assets.* | xargs -P 8 -n 1 bash -c '
      base="$1"; url="$2"
      [ "$(curl -fsS --max-time 10 -o /dev/null -w "%{size_download}" "$base$url")" -gt 0 ] || { echo "failed asset: $url" >&2; exit 1; }
    ' _ "$base" || rc=1
  fi

  if [ "$rc" -eq 0 ]; then
    printf '%s\n' "${apis[@]}" | xargs -P 4 -n 1 bash -c '
      base="$1"; url="$2"
      curl -fsS --max-time 10 -o /dev/null "$base$url" || { echo "failed: $url" >&2; exit 1; }
    ' _ "$base" || rc=1
  fi

  rm -rf "$tmp"
  return "$rc"
}

# Saves the exact bytes the new server produces as this release's public files.
fill_public() { # BASE_URL RELEASE_DIR
  local base="$1" dir="$2" f
  local -a paths=(showcase.js bite.js bite-web.js logo.png favicon.ico snack/bridge.js device/bridge.js kanban/bridge.js styles/Apples.css
    bite-106/bridge.js bite-106/worklet.js bite-106/Synth.css bite-106/engine.wasm
    bite-106/app.webmanifest bite-106/icon-180.png bite-106/icon-192.png bite-106/icon-512.png bite-106/preview.png)
  for f in "$dir"/server/site/cards/*.png; do paths+=("cards/${f##*/}"); done
  for f in "$dir"/server/site/*.css; do paths+=("styles/${f##*/}"); done
  for f in $(sed -n 's/.*style: "\([A-Za-z]*\.css\)".*/\1/p' "$dir/server/site/registry.blood"); do paths+=("styles/$f"); done
  for f in "$dir"/dist/examples/*.wasm; do paths+=("wasm/examples/${f##*/}"); done
  for f in "$dir"/dist/examples/sigma/*.{js,css,svg,ttf,wasm}; do paths+=("sigma/${f##*/}"); done
  printf '%s\n' "${paths[@]}" | xargs -P 8 -n 1 bash -c '
    base="$1"; dir="$2"; path="$3"
    mkdir -p "$dir/public/$(dirname "$path")"
    curl -fsS --max-time 20 -o "$dir/public/$path" "$base/$path" || { echo "error: the new server does not serve /$path" >&2; exit 1; }
    [ -s "$dir/public/$path" ] || { echo "error: empty asset: /$path" >&2; exit 1; }
  ' _ "$base" "$dir" || die "failed to fetch public assets"
  cp "$dir/public/bite-web.js" "$dir/public/sigma/bite-web.js" # bite.js imports it from its own directory
  find "$dir/public" -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.wasm' \) -print0 |
    xargs -0 -P 4 -n 1 bash -c '
      cache="$1"; f="$2"
      h=$(sha256sum "$f" | awk "{print \$1}")
      cached="$cache/$h.br"
      if [ ! -f "$cached" ]; then
        tmp="$cached.tmp.$$"
        brotli -q 11 -f -c "$f" > "$tmp" && mv -f "$tmp" "$cached"
      fi
      cp -f "$cached" "$f.br" && touch "$f.br"
    ' _ "$BR_CACHE"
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
  (cd "$BUILD" && BITE_DEPLOY=1 BITE_BR_CACHE="$BR_CACHE" ./build-showcase.sh)
  step "Snapshotting $RELEASE to $dir"
  rm -rf "$dir"
  mkdir -p "$dir"
  tar -C "$BUILD" --exclude=.git --exclude='dist/.stamps' --exclude='dist/.br-cache' --exclude='dist/examples/*.raw.wasm' -cf - . | tar -C "$dir" -xf -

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

# Nightly jobs write problems to this file. It must be empty before anything new is published.
check_alerts() {
  local file="$BITE_HOME/data/alerts.log"
  if [ -s "$file" ]; then
    cat "$file" >&2
    die "nightly checks found problems. Fix them, empty $file, and deploy again"
  fi
}

publish_site() {
  local live id commit target old='' base="http://127.0.0.1:$PORT" i path css
  live=$(realpath "$BITE_HOME/current")
  id=${live##*/}
  [ -f "$live/server/site/Landing.html" ] || die "deploy a showcase with site support first"
  commit=$(git -C "$REPO" rev-parse --verify "$1^{commit}")
  target="sites/$commit"
  scratch=$(mktemp -d "$STAGE/site.XXXXXX")
  step "Rendering website $commit for $id"
  git -C "$REPO" archive "$commit" server/site/Landing.html server/site/home.md 'server/site/*.css' docs README.md BENCHMARKS.md | tar -xf - -C "$scratch"
  cp "$live/examples/apples/Apples.css" "$scratch/server/site/"
  mkdir -p "$scratch/examples/apples"
  cp "$live/examples/apples/Apples.blh" "$scratch/examples/apples/"
  cp "$live/VERSION" "$scratch/"
  local styles
  styles=$(cd "$scratch/server/site" && sha256sum *.css | sha256sum | cut -c1-16)
  mkdir -p "$scratch/pages" "$live/sites"
  "$live/dist/server" --root "$scratch" --release "$id" --releases-dir "$BITE_HOME/releases" --render-site "$scratch/pages"
  grep -q '<main ' "$scratch/pages/0.html" || die 'missing homepage'
  if grep -Eq '\{\{[a-z_]+\}\}' "$scratch/pages/0.html"; then die 'unresolved homepage slot'; fi
  sed -i "s|href=\"/r/$id/styles/|href=\"/r/$id/site-$styles/styles/|g" "$scratch"/pages/*.html
  if grep -q '<h1>Render error</h1>' "$scratch"/pages/*.html; then die 'page rendering failed'; fi
  mkdir -p "$scratch/pages/src/server/site"
  cp -r "$scratch/docs" "$scratch/README.md" "$scratch/BENCHMARKS.md" "$scratch/pages/src/" # for check-links.sh
  cp "$scratch/server/site/Landing.html" "$scratch/server/site/home.md" "$scratch/pages/src/server/site/"
  local -a fetch=() expected=()
  mkdir "$scratch/check"
  while read -r i path; do
    fetch+=("$base$path" -o "$scratch/check/$i.html")
    expected+=("$i.html")
  done < "$scratch/pages/paths"
  for css in "$scratch"/server/site/*.css; do
    [ -s "$css" ] || die "empty stylesheet: ${css##*/}"
    fetch+=("$base/r/$id/site-$styles/styles/${css##*/}" -o "$scratch/check/${css##*/}")
  done
  if [ ! -d "$live/public/site-$styles" ]; then
    mkdir -p "$scratch/assets/styles"
    cp "$scratch"/server/site/*.css "$scratch/assets/styles/"
    brotli -q 4 "$scratch"/assets/styles/*.css
    mv "$scratch/assets" "$live/public/site-$styles"
  fi
  if [ ! -d "$live/$target" ]; then mv "$scratch/pages" "$live/$target"; fi
  if [ -L "$live/site" ]; then old=$(readlink "$live/site"); fi
  step "Switching and checking website $commit"
  ln -sfn "$target" "$live/site.next"
  mv -Tf "$live/site.next" "$live/site"
  if (
    curl -fsS --fail-early --max-time 5 "${fetch[@]}" || exit 1
    for path in "${expected[@]}"; do cmp "$live/site/$path" "$scratch/check/$path" || exit 1; done
    for css in "$scratch"/server/site/*.css; do cmp "$css" "$scratch/check/${css##*/}" || exit 1; done
  ); then
    step "Website $commit is live on $id"
  else
    if [ -n "$old" ]; then
      ln -sfn "$old" "$live/site.next"
      mv -Tf "$live/site.next" "$live/site"
    else
      unlink "$live/site"
    fi
    die 'website check failed; restored previous pages'
  fi
}

case "${1:-}" in
  site) check_alerts; publish_site "${2:-HEAD}" ;;
  build) build_release "${2:-HEAD}" ;;
  use) use_release "${2:?usage: deploy.sh use RELEASE}" ;;
  rollback)
    [ -L "$BITE_HOME/previous" ] || die "no previous release"
    use_release "$(basename "$(readlink "$BITE_HOME/previous")")" ;;
  *) check_alerts; build_release "${1:-HEAD}"; use_release "$RELEASE"; prune ;;
esac
