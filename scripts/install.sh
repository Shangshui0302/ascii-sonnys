#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${ASCII_SONNYS_REPO:-https://github.com/Shangshui0302/ascii-sonnys.git}"
INSTALL_DIR="${ASCII_SONNYS_HOME:-$HOME/.local/share/ascii-sonnys}"
BIN_DIR="${ASCII_SONNYS_BIN_DIR:-$HOME/.local/bin}"
BIN_LINK="$BIN_DIR/sonnys"

if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "$BIN_LINK"
  rm -rf "$INSTALL_DIR"
  echo "✓ Uninstalled sonnys from $INSTALL_DIR"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "✗ Node.js >= 18 is required but was not found on PATH." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if (( NODE_MAJOR < 18 )); then
  echo "✗ Node.js >= 18 is required (found v$(node -p 'process.versions.node'))." >&2
  exit 1
fi

if ! command -v git >/dev/null 2>&1; then
  echo "✗ git is required to install ascii-sonnys." >&2
  exit 1
fi

mkdir -p "$(dirname "$INSTALL_DIR")" "$BIN_DIR"

if [[ -d "$INSTALL_DIR/.git" ]]; then
  echo "→ Updating existing installation in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only
else
  echo "→ Cloning ascii-sonnys into $INSTALL_DIR..."
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/bin/sonnys.mjs"
ln -sf "$INSTALL_DIR/bin/sonnys.mjs" "$BIN_LINK"

echo "✓ Installed sonnys -> $BIN_LINK"
if [[ ":$PATH:" != *":$BIN_DIR:"* ]]; then
  echo ""
  echo "Note: $BIN_DIR is not in your PATH. Add this line to your shell profile:"
  echo "  export PATH=\"$BIN_DIR:\$PATH\""
fi
echo ""
echo "Run 'sonnys --open' to launch the workbench, or 'sonnys --help' for CLI commands."
