#!/bin/bash

set -e

# PM2 按账号管理进程。整份脚本用 sudo 运行会另起一套 root 服务。
if [ "$(id -un)" != newstar ]; then
  echo "❌ 请以 newstar 账号执行 bash deploy-prod.sh，不要用 sudo 启动整个脚本。" >&2
  exit 1
fi

# 使用部署账号的 Node 工具链
export NVM_DIR="/home/newstar/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

PROJECT_DIR="/home/newstar/wellbeing"
API_DIR="$PROJECT_DIR/api"
FRONTEND_DIR="$PROJECT_DIR"
NGINX_WWW_DIR="$FRONTEND_DIR/dist"

# Load the production upload settings before build/restart so `pm2 --update-env`
# replaces any FTP values retained by the previous process.
if [ -f "$API_DIR/.env" ]; then
  set -a
  . "$API_DIR/.env"
  set +a
fi

# Production always uses FTP, regardless of NODE_ENV or values retained by PM2.
export UPLOAD_PROVIDER=ftp
# The current FTP control endpoint advertises its trusted internal PASV host.
export FTP_ALLOW_SEPARATE_TRANSFER_HOST=true
for required_ftp_var in FTP_HOST FTP_USER FTP_PASSWORD FTP_CDN_DOMAIN FTP_BASE_DIR; do
  if [ -z "${!required_ftp_var:-}" ]; then
    echo "❌ 缺少生产 FTP 配置: $required_ftp_var"
    exit 1
  fi
done

echo "========================================"
echo "🚀 开始部署 Wellbeing 系统..."
echo "========================================"

cd "$FRONTEND_DIR"
echo "部署目录: $PWD"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "部署版本: $(git rev-parse --abbrev-ref HEAD) @ $(git rev-parse --short HEAD)"
fi

# 两个用户可以拥有同名的 PM2 应用。只重启已有服务，不抢占端口。
command -v pm2 >/dev/null && command -v curl >/dev/null || {
  echo "❌ 部署需要 pm2 和 curl。" >&2
  exit 1
}
manager=(pm2)
api_running() {
  "${manager[@]}" pid wellbeing-api | grep -Eq '^[1-9][0-9]*$'
}
api_status() {
  curl --noproxy '*' -s --max-time 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:4000/api/$1"
}

owner=newstar
if ! api_running && api_status activity-packs >/dev/null; then
  # 旧生产服务由 root 的 PM2 托管，沿用该守护进程的 Node 版本及应用配置。
  if sudo test -S /root/.pm2/rpc.sock; then
    daemon=$(sudo cat /root/.pm2/pm2.pid)
    node_path=$(sudo readlink "/proc/$daemon/exe")
    bin=$(dirname "$node_path")
    manager=(sudo -H env PM2_HOME=/root/.pm2 PATH="$bin:/usr/local/bin:/usr/bin:/bin" "$bin/pm2")
    owner=root
  fi
  if ! api_running; then
    echo "❌ 4000 端口已占用，找不到对应的 wellbeing-api。请检查 sudo ss -ltnp 'sport = :4000'。" >&2
    exit 1
  fi
fi
echo "后端进程管理: $owner 的 PM2"

# Git 不跟踪 dist。源码部署不能仅凭旧构建文件存在就跳过构建。
if [ -d src ]; then
  echo "📦 [1/5] 正在安装前端依赖..."
  npm install --include=dev
elif [ ! -e .git ] && [ -f dist/index.html ]; then
  echo "📦 [1/5] 使用无源码便携包中的前端运行文件"
else
  echo "❌ 未找到前端源码，请检查部署目录和分支。" >&2
  exit 1
fi

echo "📦 [2/5] 正在检查并安装后端依赖..."
cd "$API_DIR"
npm install

echo "🎵 正在检查伴奏分离运行环境..."
bash "$API_DIR/music/install-runtime.sh"

echo "🏗️  [3/5] 正在构建后端 (Next.js Build)..."
npm run build

echo "🔄 [4/5] 正在更新后台服务..."
if [ "$owner" = root ]; then
  "${manager[@]}" restart wellbeing-api
elif pm2 describe wellbeing-api >/dev/null 2>&1; then
  pm2 restart wellbeing-api --update-env
else
  pm2 start npm --name "wellbeing-api" -- start
fi

# PM2 返回成功时，Next.js 可能还在启动。新接口未登录时应返回 401，旧服务返回 404。
for route in activity-packs imported-artifacts; do
  for attempt in {1..15}; do
    status=$(api_status "$route" || true)
    if [ "$status" = 401 ] && api_running; then break; fi
    sleep 1
  done
  if [ "$status" != 401 ] || ! api_running; then
    echo "❌ /api/$route 返回 ${status:-连接失败}，预期 401。请检查部署版本及 $owner 的 PM2 服务日志。" >&2
    exit 1
  fi
done

# 新 API 就绪后，直接在 Nginx 现有目录中重新构建，无需重启 Nginx。
cd "$FRONTEND_DIR"
echo "🏗️  [5/5] 正在更新前端..."
if [ -d src ]; then
  npm run build
fi
for file in index.html workbench-v6/song-music-backend.js workbench-v6/yoga-existing-backend.js; do
  if [ ! -s "$NGINX_WWW_DIR/$file" ]; then
    echo "❌ 缺少前端文件: $NGINX_WWW_DIR/$file" >&2
    exit 1
  fi
done
entry=$(grep -Eo 'assets/main-[[:alnum:]_-]+\.js' "$NGINX_WWW_DIR/index.html" | head -n 1)
if [ -z "$entry" ] || [ ! -s "$NGINX_WWW_DIR/$entry" ]; then
  echo "❌ 前端入口脚本不存在，请检查 dist/index.html。" >&2
  exit 1
fi
echo "前端入口: /$entry"

echo "========================================"
echo "✅ 部署完成！"
echo "🌐 前端静态文件: $NGINX_WWW_DIR/"
echo "🔧 后端 API:     $owner 的 PM2 / wellbeing-api (端口 4000)"
echo "🌍 访问地址:     http://localhost:80"
echo "========================================"
