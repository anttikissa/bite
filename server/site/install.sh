#!/bin/sh
# Bite installer: curl https://bite.kissa.dev/install.sh | sh
# Downloads the latest Bite release, builds the `bite` command, and removes the download.
# If Blood or Clang is missing, it asks first, then installs them. -y answers yes:
#   curl https://bite.kissa.dev/install.sh | sh -s -- -y
# On each install, this script sends a one-time ping to bite.kissa.dev, for example:
#   version=0.0.29.2&os=Darwin&arch=arm64
# Set DO_NOT_TRACK=1 to skip this.
# Everything runs from main at the end, so a download that stops halfway runs nothing.
set -eu

fail() {
  echo "$1" >&2
  exit 1
}

mark() {
  if [ -n "$1" ]; then echo "  [ ] $2"; else echo "  [x] $2"; fi
}

# Blood compiles with Clang, and links browser apps with wasm-ld.
find_missing() {
  need_blood="" need_clang="" clang_install=""
  command -v blood >/dev/null || need_blood=1
  [ -z "${BLOOD_CC:-}" ] || return 0
  if [ "$(uname -s)" = Darwin ]; then
    # Apple's own Clang cannot build browser apps.
    [ -x /opt/homebrew/opt/llvm/bin/clang ] && [ -x /opt/homebrew/opt/lld/bin/wasm-ld ] && return 0
    need_clang=1
    if command -v brew >/dev/null; then clang_install="brew install llvm lld"; fi
    return 0
  fi
  command -v clang >/dev/null && command -v wasm-ld >/dev/null && return 0
  need_clang=1
  sudo=""
  [ "$(id -u)" = 0 ] || sudo="sudo "
  if command -v apt-get >/dev/null; then clang_install="${sudo}env DEBIAN_FRONTEND=noninteractive apt-get install -y clang lld"
  elif command -v dnf >/dev/null; then clang_install="${sudo}dnf install -y clang lld"
  elif command -v pacman >/dev/null; then clang_install="${sudo}pacman -S --needed --noconfirm clang lld"
  fi
}

install_missing() {
  echo "Bite needs:"
  mark "$need_blood" "Blood${blood_ver:+ $blood_ver}"
  mark "$need_clang" "Clang and wasm-ld${clang_install:+ ($clang_install)}"
  if [ -n "$need_clang" ] && [ -z "$clang_install" ]; then
    fail "Install Clang 18 or newer (16+ on x86_64) and wasm-ld (on a Mac: Homebrew's llvm and lld), then run this again."
  fi
  if [ -z "$yes" ]; then
    # stdin is this script, so the question reads the terminal.
    (: </dev/tty) 2>/dev/null || fail "Run this again with -y to install what is missing."
    printf "Install what is missing? [Y/n] "
    read -r answer </dev/tty || exit 1
    case "$answer" in ""|[Yy]*) ;; *) fail "Nothing was installed." ;; esac
  fi
  if [ -n "$need_clang" ]; then
    echo "Installing Clang and wasm-ld"
    case "$clang_install" in *apt-get*) ${sudo}apt-get update </dev/null || fail "Could not update the package list." ;; esac
    $clang_install </dev/null || fail "Could not install Clang and wasm-ld."
  fi
  if [ -n "$need_blood" ]; then
    echo "Installing Blood${blood_ver:+ $blood_ver}"
    blood_installer=$(curl -fsSL https://blood-lang.org/install.sh) || fail "Could not download Blood's installer."
    if [ -n "$blood_ver" ]; then
      printf '%s\n' "$blood_installer" | sh -s -- --version "$blood_ver" || fail "Blood was not installed, so Bite was not installed."
    else
      printf '%s\n' "$blood_installer" | sh || fail "Blood was not installed, so Bite was not installed."
    fi
  fi
}

main() {
  yes=""
  for arg in "$@"; do
    case "$arg" in
      -y) yes=1 ;;
      *) fail "Unknown option: $arg (only -y)" ;;
    esac
  done
  case ":$PATH:" in *":$HOME/.blood/bin:"*) need_path="" ;; *) need_path=1 ;; esac
  export PATH="$HOME/.blood/bin:$PATH"
  repo=https://github.com/anttikissa/bite
  command -v git >/dev/null || fail "Bite needs git. Install git, then run this again."

  tag=$(git ls-remote --tags --refs --sort=-v:refname "$repo" 'v*' | sed -n '1s|.*refs/tags/||p')
  [ -n "$tag" ] || fail "Could not find the latest Bite release."
  blood_ver=$(curl -fsSL "https://raw.githubusercontent.com/anttikissa/bite/$tag/package.lock" 2>/dev/null | sed -n 's/.*ref: "refs\/tags\/v\([0-9.]*\)".*/\1/p' | head -n 1 || true)

  find_missing
  if [ -n "$need_blood$need_clang" ]; then install_missing; fi

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM
  echo "Downloading Bite $tag"
  git init --quiet "$tmp/bite"
  git -C "$tmp/bite" fetch --quiet --depth 1 "$repo" "refs/tags/$tag"
  git -C "$tmp/bite" checkout --quiet FETCH_HEAD
  have_blood=$(blood --version | awk '{print $2}')
  if [ -n "$blood_ver" ] && [ "$have_blood" != "$blood_ver" ]; then
    echo "Updating packages for Blood $have_blood"
    (cd "$tmp/bite" && blood pkg update) || fail "Bite $tag needs Blood $blood_ver (found $have_blood). Switch with: blood toolchain install $blood_ver && blood toolchain default $blood_ver"
  fi
  echo "Building the bite command"
  (cd "$tmp/bite" && ./install.sh)

  if [ "${DO_NOT_TRACK:-0}" = 0 ]; then
    curl -fsS -m 5 -o /dev/null -X POST \
      "https://bite.kissa.dev/api/installed?version=${tag#v}&os=$(uname -s)&arch=$(uname -m)" 2>/dev/null || true
  fi

  echo
  if [ -n "$need_path" ]; then
    echo "Add Blood and Bite to your PATH:"
    echo '  export PATH="$HOME/.blood/bin:$PATH"'
    echo
  fi
  echo "Bite $tag is installed. Add it to a Blood project with:"
  echo "  blood pkg add github:anttikissa/bite@$tag --path pkg/bite"
}

main "$@"
