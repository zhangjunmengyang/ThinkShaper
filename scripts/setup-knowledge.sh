#!/bin/bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
if [[ "$(uname)" == Darwin ]]; then default_dir="$HOME/Library/Application Support/ThinkShaper"; else default_dir="${XDG_CONFIG_HOME:-$HOME/.config}/thinkshaper"; fi
directory="${THINKSHAPER_CONFIG_DIR:-$default_dir}/runtime"
mkdir -p "$directory"
if [[ ! -x "$directory/bin/python" ]]; then
  if command -v uv >/dev/null; then uv venv --python 3.11 --seed "$directory"
  elif [[ -x "$HOME/.local/bin/uv" ]]; then "$HOME/.local/bin/uv" venv --python 3.11 --seed "$directory"
  else "${PYTHON:-python3}" -m venv "$directory"; fi
fi
"$directory/bin/python" -m pip install --disable-pip-version-check -r "$root/server/knowledge/requirements.txt"
if [[ "$(uname)" == Darwin ]]; then
  xcrun swiftc -O "$root/server/knowledge/ocr.swift" -o "$directory/ocr"
fi
if [[ -z "${A2K_ASR_URL:-}" && "${1:-}" != "--no-model" ]]; then
  "$directory/bin/python" -c 'import sys; from faster_whisper.utils import download_model; download_model("tiny", output_dir=sys.argv[1])' "$directory/whisper-tiny"
fi
