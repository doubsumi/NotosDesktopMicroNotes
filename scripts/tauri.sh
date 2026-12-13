#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  dev|build) ;;
  *)
    echo "Usage: scripts/tauri.sh <dev|build> [tauri arguments]" >&2
    exit 2
    ;;
esac

require() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "$1 is required. $2" >&2
    exit 127
  fi
}

require node "Install Node.js 24 LTS, then restart your terminal."
require pnpm "Install the pnpm version declared in package.json."
require rustc "Install Rust stable with rustup from https://rustup.rs/."
require cargo "Install Rust stable with rustup from https://rustup.rs/."

cd -- "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ ! -f node_modules/@tauri-apps/cli/package.json ]]; then
  echo "Run pnpm install --frozen-lockfile before starting Tauri." >&2
  exit 1
fi
exec pnpm tauri "$@"
