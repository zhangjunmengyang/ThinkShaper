#!/bin/bash
# 将 A2K 的 Chrome 扩展打包为可从见闻页面下载的本地发行件。
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir="${A2K_BROWSER_DIR:-../personal-context-apps/apps/a2k/browser}"
source_dir="$(cd "$source_dir" && pwd)"
(cd "$source_dir" && pnpm build:thinkshaper)
mkdir -p public/downloads release
stage="$(mktemp -d release/.clipper-XXXXXX)"
trap 'rm -rf "$stage"' EXIT
cp -R "$source_dir/chromium/.output/thinkshaper/chrome-mv3" "$stage/ThinkShaper-Clipper"
(cd "$stage/ThinkShaper-Clipper" && zip -q -r ../thinkshaper-clipper.zip .)
mv "$stage/thinkshaper-clipper.zip" public/downloads/
if [[ -d release/ThinkShaper-Clipper ]]; then mv release/ThinkShaper-Clipper "$stage/previous"; fi
mv "$stage/ThinkShaper-Clipper" release/ThinkShaper-Clipper
