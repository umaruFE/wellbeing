#!/usr/bin/env bash
# Run on the GPU machine. The scheduler listens on its private interface.
set -eu
cd "$(dirname "$0")"
umask 077
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; new DatabaseSync(':memory:').close()" || {
  echo '需要支持 node:sqlite 的 Node.js（推荐 22.13 或更新版本）。' >&2; exit 1;
}
export LISTEN_HOST="${LISTEN_HOST:-10.60.103.245}"
export PORT="${PORT:-8199}"
export GPU_QUEUE_DB="${GPU_QUEUE_DB:-$PWD/gpu-queue.sqlite}"
if [ -z "${GPU_SCHEDULER_TOKEN:-}" ]; then
  read -r -s -p '输入现有 n8n ComfyUI HTTP Bearer 的令牌值: ' GPU_SCHEDULER_TOKEN
  echo
fi
export GPU_SCHEDULER_TOKEN
export COMFYUI_BEARER_TOKEN="${COMFYUI_BEARER_TOKEN:-$GPU_SCHEDULER_TOKEN}"
if [ -z "$GPU_SCHEDULER_TOKEN" ]; then echo '缺少服务鉴权' >&2; exit 1; fi
if [ ! -f workers.json ]; then
  python3 - <<'PY'
import json, os, socket
from pathlib import Path
private = os.environ["LISTEN_HOST"]
with socket.socket() as check:
    check.bind((private, 0))
groups = {}
for port in range(8188,8196):
    host = "127.0.0.1"
    for candidate in dict.fromkeys([host, private]):
        try:
            with socket.create_connection((candidate,port), timeout=1):
                host = candidate
                break
        except OSError:
            continue
    groups.setdefault(host, []).append(port)
workers = [{"host":h,"ports":p,"kinds":["image","voice","music"]} for h,p in groups.items()]
# The published video workflows currently use a separate machine with video models.
workers.append({"host":"117.50.199.231","ports":[8188],"kinds":["video"]})
with Path("workers.json").open("x") as f:
    json.dump(workers,f,indent=2)
PY
fi
nohup node server.mjs workers.json >>scheduler.log 2>&1 </dev/null &
scheduler_pid=$!
for attempt in {1..12}; do
  sleep 1
  if ! kill -0 "$scheduler_pid" 2>/dev/null; then tail -n 8 scheduler.log >&2; exit 1; fi
  if python3 - <<'PY'
import json,os,sys,urllib.request
from urllib.error import HTTPError, URLError
url="http://%s:%s/health"%(os.environ["LISTEN_HOST"],os.environ["PORT"])
req=urllib.request.Request(url,headers={"Authorization":"Bearer "+os.environ["GPU_SCHEDULER_TOKEN"]})
try:
    with urllib.request.urlopen(req,timeout=2) as res:
        data=json.load(res)
    print(url)
    for row in data["workers"]: print(row["origin"], ",".join(row["kinds"]), "在线" if row["online"] else "离线")
except (OSError, HTTPError, URLError):
    sys.exit(1)
PY
  then exit 0; fi
done
echo '尚未取得健康响应，请查看 scheduler.log 及 workers.json 的地址和鉴权。' >&2
exit 1
