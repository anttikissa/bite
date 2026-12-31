#!/usr/bin/env sh
# Full-optimization build for special releases (full LTO, plus wasm-opt for showcase).
# Default builds Bite itself only; pass --showcase to also super-optimize all examples.
set -eu
cd "$(dirname "$0")"

step() { printf '==> %s\n' "$*" >&2; }

if [ "${1:-}" = "--showcase" ]; then
  step "Running full-optimization showcase build"
  ./build-showcase.sh --full
  step "Checking Hello World size budget"
  ./check-size.sh
else
  step "Running full-optimization Bite build"
  ./build.sh --full
  step "Testing Bite packages"
  export PATH="$HOME/.blood/bin:$PATH"
  blood test pkg/bite/ pkg/bite.server/
  step "Checking Hello World size budget"
  ./check-size.sh
fi
