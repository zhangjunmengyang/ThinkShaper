#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then echo "Mac 构建需要 macOS 和 Xcode 命令行工具。" >&2; exit 1; fi
npm run build
mkdir -p release
stage="$(mktemp -d release/.build-XXXXXX)"
trap 'rm -rf "$stage"' EXIT
bundle="$stage/ThinkShaper.app"
resources="$bundle/Contents/Resources"
mkdir -p "$bundle/Contents/MacOS" "$resources/mac" "$resources/integrations/pi"
cp mac/Info.plist "$bundle/Contents/"
cp mac/server.mjs "$resources/mac/"
cp package.json package-lock.json "$resources/"
cp integrations/pi/{package.json,index.mjs,local-agents.mjs,model-config.mjs,server.mjs} "$resources/integrations/pi/"
cp "$(node -p 'process.execPath')" "$resources/node"
cp -R dist "$resources/"
(cd "$resources" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
xcrun swiftc -O -target "$(uname -m)-apple-macos14.0" mac/main.swift -o "$bundle/Contents/MacOS/ThinkShaper"
codesign --force --sign - "$bundle"
# Keep the last working bundle available until its replacement is complete.
if [[ -d release/ThinkShaper.app ]]; then mv release/ThinkShaper.app "$stage/previous.app"; fi
if ! mv "$bundle" release/ThinkShaper.app; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" release/ThinkShaper.app; fi
  exit 1
fi
echo "release/ThinkShaper.app"
