#!/usr/bin/env bash
# Build the npm distribution of this MCP server.
#
# 1. Copies server.ts, mod.ts and src/ into dist-node/.
# 2. Installs the npm builds of @mcpview/server and @mcpview/compose at the
#    ranges pinned in deno.json (runtime-neutral, no Deno.* globals).
# 3. Bundles server.ts with esbuild into dist-node/bin/<name>.mjs
#    (import.meta.main forced to true so the CLI starts under any Node >= 20).
# 4. Copies runtime assets and writes a dependency-free bin/package.json.
#
# Usage: bash scripts/build-node.sh        Output: dist-node/bin (npm publish from there)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist-node"
cd "$ROOT_DIR"

read_json() { node -e "const d=JSON.parse(require('fs').readFileSync('deno.json','utf8'));console.log($1)"; }
PKG_NAME="$(read_json 'd.name')"
VERSION="$(read_json 'd.version')"
BIN_NAME="${PKG_NAME#@casys/}"
DESCRIPTION="$(read_json "d.description ?? 'MCP server: $BIN_NAME'")"
dep_range() { read_json "(d.imports['$1'] ?? '').split('@').pop()"; }
SERVER_RANGE="$(dep_range '@mcpview/server')"
COMPOSE_RANGE="$(dep_range '@mcpview/compose')"
# Runtime files resolved at run time through import.meta.url, relative to bin/.
ASSETS=(${NODE_ASSETS:-})
# Built widgets (one self-contained HTML per widget): @mcpview/server resolves
# ./ui-dist/<widget>/index.html relative to the bundle (bin/).
for widget_html in src/ui/dist/*/index.html; do
  [[ -f "$widget_html" ]] || continue
  widget_name="$(basename "$(dirname "$widget_html")")"
  ASSETS+=("$widget_html:ui-dist/$widget_name/index.html")
done
# Licence notices of the packages embedded in the widget bundles.
if [[ -f THIRD_PARTY_NOTICES.md ]]; then ASSETS+=("THIRD_PARTY_NOTICES.md:THIRD_PARTY_NOTICES.md"); fi
if [[ -f src/runtime/run_fmi2.py ]]; then ASSETS+=("src/runtime/run_fmi2.py:runtime/run_fmi2.py"); fi

echo "[build-node] $PKG_NAME@$VERSION (server $SERVER_RANGE, compose $COMPOSE_RANGE)"
rm -rf "$DIST_DIR"
mkdir -p "$DIST_DIR/bin"
cp server.ts mod.ts "$DIST_DIR/"
cp -r src "$DIST_DIR/src"
find "$DIST_DIR" -name "*_test.ts" -delete

cat > "$DIST_DIR/package.json" <<JSON
{ "name": "${PKG_NAME}-build", "private": true, "type": "module" }
JSON
pushd "$DIST_DIR" >/dev/null
npm install --no-fund --no-audit --silent esbuild@^0.25.12 \
  "@mcpview/server@${SERVER_RANGE}" "@mcpview/compose@${COMPOSE_RANGE}"
./node_modules/.bin/esbuild server.ts \
  --bundle --platform=node --target=node20 --format=esm \
  --define:import.meta.main=true \
  --outfile="bin/${BIN_NAME}.mjs" \
  --external:node:* \
  --banner:js='#!/usr/bin/env node
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'
chmod +x "bin/${BIN_NAME}.mjs"
popd >/dev/null

for asset in ${ASSETS[@]+"${ASSETS[@]}"}; do
  src="${asset%%:*}"; dest="$DIST_DIR/bin/${asset#*:}"
  mkdir -p "$(dirname "$dest")"; cp "$src" "$dest"
done
cp LICENSE README.md "$DIST_DIR/bin/" 2>/dev/null || true

FILES_JSON="$(printf '"%s",' "${BIN_NAME}.mjs" LICENSE README.md $(for a in ${ASSETS[@]+"${ASSETS[@]}"}; do echo "${a#*:}"; done))"
cat > "$DIST_DIR/bin/package.json" <<JSON
{
  "name": "${PKG_NAME}",
  "version": "${VERSION}",
  "description": $(node -e 'console.log(JSON.stringify(process.argv[1]))' "$DESCRIPTION"),
  "type": "module",
  "bin": { "${BIN_NAME}": "${BIN_NAME}.mjs" },
  "files": [${FILES_JSON%,}],
  "engines": { "node": ">=20.0.0" },
  "license": "MIT",
  "repository": { "type": "git", "url": "git+https://github.com/superWorldSavior/${BIN_NAME}.git" },
  "keywords": ["mcp", "mcp-server", "model-context-protocol", "mcp-apps", "engineering-toolchain", "mcpview", "3d-printing", "manufacturing", "slicer", "prusaslicer", "deno", "typescript"]
}
JSON
echo "[build-node] ready: $DIST_DIR/bin ($(du -sh "$DIST_DIR/bin/${BIN_NAME}.mjs" | cut -f1))"
