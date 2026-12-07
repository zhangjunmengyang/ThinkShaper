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
mkdir -p "$resources/scripts"
cp scripts/setup-knowledge.sh "$resources/scripts/"
cp -R server vendor skills "$resources/"
cp integrations/pi/{package.json,index.mjs,tool-budget.mjs,local-agents.mjs,model-config.mjs,server.mjs} "$resources/integrations/pi/"
cp "$(node -p 'process.execPath')" "$resources/node"
cp -R dist "$resources/"
(cd "$resources" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
xcrun swiftc -O -target "$(uname -m)-apple-macos14.0" mac/main.swift -o "$bundle/Contents/MacOS/ThinkShaper"
codesign --force --sign - "$bundle"
# AppKit's file picker authenticates the running process against its on-disk
# bundle. Finish staging before closing that exact copy and swapping it out.
destination="$(pwd -P)/release/ThinkShaper.app"
running_pid="$(osascript -l JavaScript - "$destination" <<'JXA'
ObjC.import('AppKit')
function run(args) {
  for (const app of $.NSWorkspace.sharedWorkspace.runningApplications.js) {
    if (app.bundleURL && ObjC.unwrap(app.bundleURL.path) === args[0]) {
      if (!app.terminate) throw Error('ThinkShaper could not quit')
      return String(app.processIdentifier)
    }
  }
  return ''
}
JXA
)"
if [[ -n "$running_pid" ]]; then
  for ((i = 0; i < 100; i++)); do
    if ! kill -0 "$running_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if kill -0 "$running_pid" 2>/dev/null; then echo "当前客户端仍在使用，保留原应用。" >&2; exit 1; fi
fi
if [[ -d release/ThinkShaper.app ]]; then mv release/ThinkShaper.app "$stage/previous.app"; fi
if ! mv "$bundle" release/ThinkShaper.app; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" release/ThinkShaper.app; fi
  if [[ -n "$running_pid" ]]; then open "$destination"; fi
  exit 1
fi
if [[ -n "$running_pid" ]]; then open "$destination"; fi
echo "release/ThinkShaper.app"
