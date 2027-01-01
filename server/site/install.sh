#!/bin/sh
# Bite installer: curl https://bite.kissa.dev/install.sh | sh
# Downloads the latest Bite release, builds the `bite` command, and removes the download.
# If Blood or Clang is missing, it asks first, then installs them. -y answers yes:
#   curl https://bite.kissa.dev/install.sh | sh -s -- -y
# On each install, this script sends a one-time ping to bite.kissa.dev, for example:
#   version=0.0.30.2&os=Darwin&arch=arm64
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

pretty() {
  case "$1" in
    "$HOME"/*) printf '~/%s\n' "${1#"$HOME"/}" ;;
    "$HOME") printf '~\n' ;;
    *) printf '%s\n' "$1" ;;
  esac
}

# Returns 0 if dotted numeric version $1 is strictly less than $2.
ver_lt() {
  [ "$1" != "$2" ] || return 1
  awk -v a="$1" -v b="$2" 'BEGIN {
    na = split(a, pa, "."); nb = split(b, pb, ".");
    n = (na > nb ? na : nb);
    for (i = 1; i <= n; i++) {
      va = (i <= na ? pa[i] + 0 : 0);
      vb = (i <= nb ? pb[i] + 0 : 0);
      if (va < vb) exit 0;
      if (va > vb) exit 1;
    }
    exit 1;
  }'
}

detect_shell_rc() {
  case "$(basename "${SHELL:-/bin/sh}")" in
    zsh) rc="$HOME/.zshenv"; path_line='export PATH="$HOME/.blood/bin:$PATH"' ;;
    bash)
      if [ "$(uname -s)" = Darwin ]; then rc="$HOME/.bash_profile"; else rc="$HOME/.bashrc"; fi
      path_line='export PATH="$HOME/.blood/bin:$PATH"'
      ;;
    fish) rc="$HOME/.config/fish/config.fish"; path_line='fish_add_path $HOME/.blood/bin' ;;
    *) rc=""; path_line='export PATH="$HOME/.blood/bin:$PATH"' ;;
  esac
}

add_path() {
  [ -n "$rc" ] || return 0
  if [ -f "$rc" ] && grep -v '^#' "$rc" | grep -qF '.blood/bin'; then
    return 0
  fi
  mkdir -p "$(dirname "$rc")"
  printf '\n# Added by Bite installer\n%s\n' "$path_line" >> "$rc"
  echo "==> Added ~/.blood/bin to PATH in $(pretty "$rc")"
}

# Runs a command quietly; prints its output only if it fails.
run_quiet() {
  err_msg=$1
  shift
  if ! "$@" </dev/null >"$tmp/step.log" 2>&1; then
    echo >&2
    cat "$tmp/step.log" >&2
    fail "$err_msg"
  fi
}

report_clang_pkgs() {
  n=""
  case "$clang_install" in
    *brew*)
      n=$(grep -c 'Pouring ' "$tmp/step.log" || true)
      pkg_names="llvm and lld"
      pkg_list="llvm, lld"
      ;;
    *apt-get*)
      n=$(sed -n 's/.* \([0-9][0-9]*\) newly installed.*/\1/p' "$tmp/step.log" | tail -n 1)
      pkg_names="clang and lld"
      pkg_list="clang, lld"
      ;;
    *pacman*)
      n=$(sed -n 's/^Packages (\([0-9][0-9]*\)).*/\1/p' "$tmp/step.log" | tail -n 1)
      pkg_names="clang and lld"
      pkg_list="clang, lld"
      ;;
    *dnf*)
      n=$(sed -n 's/^Install  *\([0-9][0-9]*\) Package.*/\1/p' "$tmp/step.log" | tail -n 1)
      pkg_names="clang and lld"
      pkg_list="clang, lld"
      ;;
  esac
  case "$n" in
    ""|*[!0-9]*|0) return 0 ;;
  esac
  if [ "$n" -gt 2 ]; then
    deps=$((n - 2))
    if [ "$deps" -eq 1 ]; then
      echo "    Installed $pkg_list, and 1 dependency."
    else
      echo "    Installed $pkg_list, and $deps dependencies."
    fi
  elif [ "$n" -eq 2 ]; then
    echo "    Installed $pkg_names."
  else
    echo "    Installed $n package."
  fi
}

# Blood compiles with Clang, and links browser apps with wasm-ld.
find_missing() {
  need_blood="" need_clang="" clang_install="" sudo=""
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
  [ "$(id -u)" = 0 ] || sudo="sudo "
  if command -v apt-get >/dev/null; then clang_install="${sudo}env DEBIAN_FRONTEND=noninteractive apt-get install -y clang lld"
  elif command -v dnf >/dev/null; then clang_install="${sudo}dnf install -y clang lld"
  elif command -v pacman >/dev/null; then clang_install="${sudo}pacman -S --needed --noconfirm clang lld"
  fi
}

install_missing() {
  echo "Required tools:"
  mark "$need_blood" "Blood${blood_ver:+ $blood_ver}"
  mark "$need_clang" "Clang and wasm-ld${clang_install:+ ($clang_install)}"
  if [ -n "$need_path" ] && [ -n "$rc" ]; then
    mark "$need_path" "~/.blood/bin in PATH ($(pretty "$rc"))"
  fi
  if [ -n "$need_clang" ] && [ -z "$clang_install" ]; then
    echo
    fail "Install Clang 18 or newer (16+ on x86_64) and wasm-ld (on a Mac: Homebrew's llvm and lld), then run this again."
  fi
  if [ -z "$yes" ]; then
    # stdin is this script, so the question reads the terminal.
    (: </dev/tty) 2>/dev/null || fail "Run this again with -y to install what is missing."
    echo
    printf "Install missing tools? [Y/n] "
    read -r answer </dev/tty || exit 1
    case "$answer" in ""|[Yy]*) ;; *) fail "Nothing was installed." ;; esac
  fi
  echo
  if [ -n "$need_clang" ]; then
    if [ -n "$sudo" ] && (: </dev/tty) 2>/dev/null; then
      sudo -v </dev/tty || fail "Could not obtain sudo permission."
    fi
    case "$clang_install" in
      *apt-get*)
        echo "==> Updating apt package lists..."
        run_quiet "Could not update the package list." ${sudo}apt-get update
        echo "==> Installing Clang and wasm-ld (this can take a minute)..."
        run_quiet "Could not install Clang and wasm-ld." $clang_install
        ;;
      *brew*)
        echo "==> Installing Clang and wasm-ld (this can take a minute)..."
        run_quiet "Could not install Clang and wasm-ld." env HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 $clang_install
        ;;
      *)
        echo "==> Installing Clang and wasm-ld (this can take a minute)..."
        run_quiet "Could not install Clang and wasm-ld." $clang_install
        ;;
    esac
    report_clang_pkgs
  fi
  if [ -n "$need_blood" ]; then
    echo "==> Installing Blood${blood_ver:+ $blood_ver}..."
    blood_installer=$(curl -fsSL https://blood-lang.org/install.sh) || fail "Could not download Blood's installer."
    if [ -n "$blood_ver" ]; then
      if ! printf '%s\n' "$blood_installer" | sh -s -- --version "$blood_ver" >"$tmp/step.log" 2>&1; then
        echo >&2
        cat "$tmp/step.log" >&2
        fail "Blood was not installed, so Bite was not installed."
      fi
    else
      if ! printf '%s\n' "$blood_installer" | sh >"$tmp/step.log" 2>&1; then
        echo >&2
        cat "$tmp/step.log" >&2
        fail "Blood was not installed, so Bite was not installed."
      fi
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
  detect_shell_rc
  export PATH="$HOME/.blood/bin:$PATH"
  repo=https://github.com/anttikissa/bite
  command -v git >/dev/null || fail "Bite needs git. Install git, then run this again."

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM

  tag=$(git ls-remote --tags --refs --sort=-v:refname "$repo" 'v*' | sed -n '1s|.*refs/tags/||p')
  [ -n "$tag" ] || fail "Could not find the latest Bite release."
  blood_ver=$(curl -fsSL "https://raw.githubusercontent.com/anttikissa/bite/$tag/package.lock" 2>/dev/null | sed -n 's/.*ref: "refs\/tags\/v\([0-9.]*\)".*/\1/p' | head -n 1 || true)

  echo
  echo "Bite $tag"
  echo

  find_missing
  if [ -n "$need_blood$need_clang" ]; then install_missing; fi

  echo "==> Downloading Bite $tag..."
  run_quiet "Could not initialize temp repo." git init --quiet "$tmp/bite"
  run_quiet "Could not download Bite $tag." git -C "$tmp/bite" fetch --quiet --depth 1 "$repo" "refs/tags/$tag"
  run_quiet "Could not check out Bite $tag." git -C "$tmp/bite" checkout --quiet FETCH_HEAD
  if [ -z "$blood_ver" ] && [ -f "$tmp/bite/package.lock" ]; then
    blood_ver=$(sed -n 's/.*ref: "refs\/tags\/v\([0-9.]*\)".*/\1/p' "$tmp/bite/package.lock" | head -n 1 || true)
  fi
  have_blood=$(blood --version | awk 'NR==1 {print $2}')
  if [ -n "$blood_ver" ] && [ "$have_blood" != "$blood_ver" ]; then
    if ver_lt "$have_blood" "$blood_ver"; then
      echo "==> Updating Blood from $have_blood to $blood_ver..."
      if blood toolchain install "$blood_ver" </dev/null >"$tmp/step.log" 2>&1 \
        && blood toolchain default "$blood_ver" </dev/null >>"$tmp/step.log" 2>&1; then
        :
      else
        blood_installer=$(curl -fsSL https://blood-lang.org/install.sh) || fail "Could not download Blood's installer."
        if ! printf '%s\n' "$blood_installer" | sh -s -- --version "$blood_ver" >"$tmp/step.log" 2>&1; then
          echo >&2
          cat "$tmp/step.log" >&2
          fail "Could not update Blood to $blood_ver."
        fi
      fi
    else
      echo "==> Updating packages for Blood $have_blood..."
      run_quiet "Bite $tag needs Blood $blood_ver (found $have_blood). Switch with: blood toolchain install $blood_ver && blood toolchain default $blood_ver" sh -c 'cd "$1" && blood pkg update' sh "$tmp/bite"
    fi
  fi
  echo "==> Building bite..."
  run_quiet "Could not build bite." sh -c 'cd "$1" && ./install.sh' sh "$tmp/bite"
  if [ -n "$need_path" ]; then
    add_path
  fi

  if [ "${DO_NOT_TRACK:-0}" = 0 ]; then
    curl -fsS -m 5 -o /dev/null -X POST \
      "https://bite.kissa.dev/api/installed?version=${tag#v}&os=$(uname -s)&arch=$(uname -m)" 2>/dev/null || true
  fi

  has_new=""
  if "$HOME/.blood/bin/bite" new --help >/dev/null 2>&1; then
    has_new=1
  fi

  echo
  if [ -n "$need_path" ]; then
    echo "Bite $tag is installed."
    if [ -n "$rc" ]; then
      echo "Open a new terminal, or run:"
      echo "  source $(pretty "$rc")"
    else
      echo "Add this to your shell config:"
      echo "  $path_line"
    fi
    echo
    if [ -n "$has_new" ]; then
      echo "Create a new app with:"
      echo "  bite new hello"
    else
      echo "Add Bite to a Blood project with:"
      echo "  blood pkg add github:anttikissa/bite@$tag --path pkg/bite"
    fi
  else
    if [ -n "$has_new" ]; then
      echo "Bite $tag is installed. Create a new app with:"
      echo "  bite new hello"
    else
      echo "Bite $tag is installed. Add it to a Blood project with:"
      echo "  blood pkg add github:anttikissa/bite@$tag --path pkg/bite"
    fi
  fi
}

main "$@"
