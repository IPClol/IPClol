#!/bin/bash
# Installs everything from the "I cloned myself" reel on an Apple Silicon Mac:
#   voice = Qwen3-TTS (via mlx-audio), video = LTX 2.3 (via ltx-2-mlx)
# Everything goes in ~/ai-clone. Delete that folder and the models listed in
# README.md to uninstall. Safe to run again if a download is interrupted.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HOME/ai-clone"
LTX_COMMIT=cfdb10dcae50a1eb444c1412bb059a9c823c24ae
die() { echo "ERROR: $*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || die "This only runs on macOS."
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || die "Needs an Apple Silicon Mac (M1 or newer). Intel Macs can't run these models."
[ "$(uname -m)" = arm64 ] || die "Terminal is running under Rosetta. Turn off 'Open using Rosetta' in Terminal's Get Info and retry."
xcode-select -p >/dev/null 2>&1 || { xcode-select --install || true; die "Finish the Apple developer tools popup, then run this again."; }

RAM=$(( $(sysctl -n hw.memsize) / 1073741824 ))
[ "$RAM" -ge 16 ] || die "This Mac has ${RAM} GB of memory; the video model needs at least 16 GB."
if [ "$RAM" -ge 32 ]; then VIDEO=dgrauet/ltx-2.3-mlx-q8; NEED=55; else VIDEO=dgrauet/ltx-2.3-mlx-q4; NEED=45; fi
FREE=$(df -g "$HOME" | awk 'NR==2 {print $4}')
echo "Memory: ${RAM} GB | Free disk: ${FREE} GB | Video model: ${VIDEO}"
[ -e "$ROOT/.models-done" ] || [ "$FREE" -ge "$NEED" ] || die "Free up some space: about ${NEED} GB is needed."

command -v brew >/dev/null || die "Install Homebrew first from https://brew.sh, then run this again."
for tool in uv ffmpeg git; do command -v "$tool" >/dev/null || brew install "$tool"; done

mkdir -p "$ROOT"
echo "== Voice tools"
[ -d "$ROOT/voice" ] || uv venv --python 3.12 "$ROOT/voice"
uv pip install --python "$ROOT/voice/bin/python" "mlx-audio[tts]==0.6.13" mlx-whisper

echo "== Video tools"
[ -d "$ROOT/ltx-2-mlx" ] || git clone https://github.com/dgrauet/ltx-2-mlx.git "$ROOT/ltx-2-mlx"
git -C "$ROOT/ltx-2-mlx" checkout -q "$LTX_COMMIT"
(cd "$ROOT/ltx-2-mlx" && uv sync --frozen)

echo "== Models (the long part)"
for m in mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16 mlx-community/whisper-large-v3-turbo \
         mlx-community/gemma-3-12b-it-4bit; do
  echo "-- $m"
  "$ROOT/voice/bin/python" -c 'import sys; from huggingface_hub import snapshot_download; snapshot_download(sys.argv[1])' "$m"
done
echo "-- $VIDEO (skipping about 40-60 GB of variants we don't use)"
"$ROOT/voice/bin/python" - "$VIDEO" "$ROOT/models/${VIDEO#*/}" <<'PY'
import sys
from huggingface_hub import snapshot_download
snapshot_download(sys.argv[1], local_dir=sys.argv[2], ignore_patterns=[
    "transformer-dev.safetensors", "transformer-distilled.safetensors",
    "*lora*", "spatial_upscaler_x1_5*", "temporal_upscaler*"])
PY
touch "$ROOT/.models-done"

cp "$HERE/clone.py" "$ROOT/clone.py"
echo
echo "Done! Try it with a short clip of yourself:"
echo "  ~/ai-clone/voice/bin/python ~/ai-clone/clone.py ~/Desktop/me.mov \"Hey, this isn't actually me.\""
