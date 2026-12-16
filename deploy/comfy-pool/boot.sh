#!/usr/bin/env bash
# 开机自启幂等引导脚本：等待 8188 就绪 → 拉起其余 GPU 卡 → 确保调度器在线。
set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"
exec >> "$SCRIPT_DIR/boot.log" 2>&1

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

log "=== boot.sh 开始执行 ==="

ENV_FILE="${GPU_SCHEDULER_ENV_FILE:-/root/.gpu-scheduler.env}"
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
  log "已加载环境变量文件: $ENV_FILE"
else
  log "警告: 未找到 $ENV_FILE，将依赖当前环境变量"
fi

LISTEN_HOST="${LISTEN_HOST:-10.60.103.245}"
PORT="${PORT:-8199}"
COMFY_DIR="${COMFYUI_DIR:-/root/ComfyUI}"
EXTRA_CARDS_SCRIPT="${EXTRA_CARDS_SCRIPT:-$SCRIPT_DIR/start-extra-cards.py}"
if [ ! -f "$EXTRA_CARDS_SCRIPT" ] && [ -f "/root/start-extra-cards.py" ]; then
  EXTRA_CARDS_SCRIPT="/root/start-extra-cards.py"
fi

# 1. 等待镜像自带的 8188 就绪（最多 10 分钟 = 300 次 * 2 秒）
ready_8188=0
for i in $(seq 1 300); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:8188/ || true)"
  if [ "$code" = "200" ] || [ "$code" = "401" ] || [ "$code" = "403" ]; then
    ready_8188=1
    log "8188 已就绪 (HTTP $code, 第 ${i} 次探测)"
    break
  fi
  sleep 2
done

if [ "$ready_8188" -ne 1 ]; then
  log "错误: 等待 10 分钟后 127.0.0.1:8188 仍未就绪，退出"
  exit 1
fi

# 2. 按 GPU 卡数拉起 1..N-1（已占用端口会自动跳过）
gpu_count="$(nvidia-smi -L | wc -l | tr -d '[:space:]')"
log "检测到 GPU 数量: $gpu_count"

if [ "$gpu_count" -gt 1 ]; then
  if [ -f "$EXTRA_CARDS_SCRIPT" ]; then
    cards=()
    for c in $(seq 1 $((gpu_count - 1))); do
      cards+=("$c")
    done
    log "启动其余 GPU 卡: ${cards[*]} (脚本: $EXTRA_CARDS_SCRIPT, comfy-dir: $COMFY_DIR)"
    python3 "$EXTRA_CARDS_SCRIPT" --comfy-dir "$COMFY_DIR" --cards "${cards[@]}"
  else
    log "警告: 未找到 start-extra-cards.py，跳过额外卡拉起"
  fi
fi

# 3. 检查调度器是否在线；未在线则拉起
health_url="http://${LISTEN_HOST}:${PORT}/health"
health_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$health_url" || true)"
if [ "$health_code" = "200" ] || [ "$health_code" = "401" ]; then
  log "调度器已在运行 ($health_url -> HTTP $health_code)，跳过启动"
else
  log "调度器未响应 ($health_url -> HTTP ${health_code:-000})，开始执行 start-scheduler.sh"
  if [ -z "${GPU_SCHEDULER_TOKEN:-}" ]; then
    log "错误: 缺少 GPU_SCHEDULER_TOKEN，无法非交互启动调度器"
    exit 1
  fi
  bash "$SCRIPT_DIR/start-scheduler.sh"
  log "调度器启动完成"
fi

if [ "${SKIP_WARMUP:-0}" != "1" ] && [ -f "$SCRIPT_DIR/warmup.py" ]; then
  log "开始预热各卡模型（Z-Image + IndexTTS2）"
  if python3 "$SCRIPT_DIR/warmup.py"; then
    log "预热完成"
  else
    log "警告: 预热未全部成功（不影响服务，详见上方输出）"
  fi
fi

log "=== boot.sh 执行结束 ==="
