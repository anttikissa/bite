#!/usr/bin/env bash
# Fails when a server or worker keeps running after `bite dev` or `bite serve` ends,
# also when Bite is killed by force. Needs dist/bite from ./build.sh.
set -euo pipefail
set -m # gives background jobs the default SIGINT action
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
BITE="$PWD/dist/bite"
APP=examples/snack
PORT="${BITE_CHECK_PORT:-4391}"
LOG=$(mktemp)
[ -x "$BITE" ] || { echo "error: run ./build.sh first" >&2; exit 1; }

descendants() { # PID
  local p
  for p in $(pgrep -P "$1" || true); do echo "$p"; descendants "$p"; done
}
alive() { # PIDS...
  local p
  for p in "$@"; do
    case "$(ps -o stat= -p "$p" 2>/dev/null)" in ''|Z*) ;; *) echo "$p" ;; esac
  done
}

bite=
cleanup() {
  [ -z "$bite" ] || kill -KILL "$bite" $(descendants "$bite") 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

echo "==> Building $APP" >&2
(cd "$APP" && "$BITE" build) >"$LOG" 2>&1 || { cat "$LOG" >&2; exit 1; }

for mode in serve dev; do
  for sig in TERM INT KILL; do
    echo "==> Checking bite $mode with SIG$sig" >&2
    (cd "$APP" && exec "$BITE" "$mode" --port "$PORT") >"$LOG" 2>&1 &
    bite=$!
    for _ in $(seq 600); do
      curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null && break
      kill -0 "$bite" 2>/dev/null || { cat "$LOG" >&2; echo "error: bite $mode did not start" >&2; exit 1; }
      sleep 0.2
    done
    sleep 1
    pids=$(descendants "$bite")
    names=$(for p in $pids; do ps -o args= -p "$p" || true; done)
    grep -q 'snack.*server' <<<"$names" && grep -q 'snack.*bots' <<<"$names" || {
      echo "$names" >&2; cat "$LOG" >&2; kill -TERM "$bite"; echo "error: server or worker is missing" >&2; exit 1; }
    kill "-$sig" "$bite"
    left=
    for _ in $(seq 60); do
      left=$(alive "$bite" $pids)
      [ -n "$left" ] || break
      sleep 0.1
    done
    wait "$bite" 2>/dev/null || true
    bite=
    if [ -n "$left" ]; then
      ps -o pid,ppid,args -p $left >&2 || true
      kill -KILL $left 2>/dev/null || true
      echo "error: processes kept running after SIG$sig to bite $mode" >&2
      exit 1
    fi
  done
done
rm -f "$LOG"
echo "Workers: all processes stop with bite dev and bite serve"
