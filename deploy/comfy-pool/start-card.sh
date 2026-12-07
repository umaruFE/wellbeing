#!/usr/bin/env bash
# Run inside the same Python environment as the existing ComfyUI installation.
set -eu
card=${1:?usage: start-card.sh GPU_INDEX (0-7)}
case "$card" in [0-7]) ;; *) echo "Expected card 0 through 7" >&2; exit 2 ;; esac
cd "${COMFYUI_DIR:-.}"
[[ -f main.py ]] || { echo 'Set COMFYUI_DIR to your ComfyUI installation directory' >&2; exit 1; }
python_bin=${COMFY_PYTHON:-python}
# Respect cloud/container visibility, including GPU UUIDs and remapped ordinals.
device=$("$python_bin" - "$card" <<'PY'
import os, sys, torch
card = int(sys.argv[1])
if card >= torch.cuda.device_count():
    sys.exit(f"GPU {card} is not visible in this Python environment")
devices = os.environ.get("CUDA_VISIBLE_DEVICES")
print(devices.split(",")[card].strip() if devices is not None else card)
PY
)
state="${COMFY_STATE_DIR:-$PWD/.gpu-workers}/card-$card"
mkdir -p "$state"/{output,temp,user}
export CUDA_VISIBLE_DEVICES="$device"
exec "$python_bin" main.py --listen "${COMFY_LISTEN:-127.0.0.1}" --port "$((8188 + card))" \
  --output-directory "$state/output" --temp-directory "$state/temp" --user-directory "$state/user"
