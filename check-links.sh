#!/usr/bin/env bash
# Checks every outside link in the docs and on the website. Needs a network connection.
set -euo pipefail
cd "$(dirname "$0")"
# A release with newer website pages keeps their sources here.
if [ -d site/src ]; then cd site/src; fi

# Solid's site refuses scripts, so its links are compared with the page list it publishes.
solid=$(curl -fsSL -m 20 https://docs.solidjs.com/llms.txt)

check() {
  local url="${1%%#*}" code
  case "$url" in
    https://docs.solidjs.com | https://docs.solidjs.com/) return ;;
    https://docs.solidjs.com/*)
      grep -qF "(${url%/}.md)" <<<"$solid" || { echo "not in Solid's page list: $url"; return 1; } ;;
    *)
      code=$(curl -sL -o /dev/null -m 20 --retry 2 -A 'Mozilla/5.0' -w '%{http_code}' "$url") || true
      [ "$code" = 200 ] || { echo "$code $url"; return 1; } ;;
  esac
}
export -f check
export solid

echo "==> Checking outside links"
grep -rhoE '(\]\(|href=")https?://[^)" ]+' docs README.md BENCHMARKS.md server/site/home.md server/site/Landing.html |
  sed -E 's/^(\]\(|href=")//; /^https:\/\/example\.com/d' | sort -u | xargs -P 8 -I{} bash -c 'check "$1"' _ {} ||
  { echo "Broken links found"; exit 1; }
echo "All outside links work"
