# 多卡 ComfyUI 部署与调度

每张卡的固定端口为 `8188 + 卡号`。四卡使用 8188–8191，八卡使用 8188–8195。所有 n8n 执行共用一个 Node.js 调度进程。调度器每 1.5 秒并行读取各个端口的队列深度，每次派单先在进程内计入负载，再提交。提交后先写入本机持久化 SQLite 队列并返回任务编号。调度器只给空闲且支持该模型的卡派单，按各业务最近一次取得空闲卡的顺序轮转，同一业务先入先出。任务已经开始运行时会运行到结束。

## 1. GPU 机器

在现有 ComfyUI 能正常生成图片和配音的 Python 环境中执行。各机器准备相同的模型、LoRA、自定义节点和 `input/voice/*.flac`。把本目录复制到机器上。以下路径和地址替换为实际值。

```bash
nvidia-smi -L
export COMFYUI_DIR=/opt/ComfyUI
export COMFY_LISTEN=10.0.0.21
pool=/opt/wellbeing/deploy/comfy-pool
mkdir -p "$COMFYUI_DIR/.gpu-workers/logs"
```

优云镜像已自动启动 8188。在 GPU 容器内直接读取 Linux 的监听端口表：

```bash
python - <<'PYTHON'
from pathlib import Path
ports = set()
for table in [Path("/proc/net/tcp"), Path("/proc/net/tcp6")]:
    if table.exists():
        for line in table.read_text().splitlines()[1:]:
            fields = line.split()
            if fields[3] == "0A":
                ports.add(int(fields[1].split(":")[1], 16))
for port in range(8188, 8196):
    print(port, "监听中" if port in ports else "未监听")
PYTHON
```

需要确认 GPU 绑定时，在 8188 执行任务期间查看进程 PID 和 GPU UUID。已安装 `ss` 的机器还可以运行 `ss -ltnp 'sport = :8188'` 查监听 PID。

```bash
nvidia-smi --query-compute-apps=pid,gpu_uuid --format=csv
nvidia-smi -L
```

若同一个 8188 进程的 PID 出现在八张卡上，说明它已在各卡建立 GPU 上下文。每条记录的显存占用及推理期间的利用率可用来判断负载。要将八张卡独立分配，在已有任务结束并取回产物后，在镜像的原 8188 服务启动配置里设置 `CUDA_VISIBLE_DEVICES=<GPU 0 的完整 UUID>`，用原管理器重启该服务。保留原有输入、输出、启动选项和鉴权。

在已运行的 8188 实例基础上，可以把同目录的 `start-extra-cards.py` 上传到实例。脚本默认寻找 `/root/ComfyUI/main.py`，继承其 Python 环境和模型参数，通过 GPU UUID 绑定新增进程的卡，并分别设置输出、用户和临时目录。每个端口响应后再启动下一张卡，已占用的端口会跳过。示例在本机回环接口启动，可由同机调度器或鉴权代理访问；调度器位于另一台机器时，使用 `--listen` 指定实际的受控内网地址。

```bash
python /root/start-extra-cards.py --cards 1 2 3 4 5 6 7
```

将 ComfyUI 的 Python 进程 PID 对应到显卡 UUID，再核对启动环境中的可见卡顺序（`CUDA_VISIBLE_DEVICES`）。若 8188 由代理监听，请核对代理后面的 ComfyUI Python 进程。以下命令适用于八张可见卡、8188 已使用卡 0、其余七个端口空闲的实例。四卡机器将循环中的卡号改为 `1 2 3`。单卡实例已有 8188 即可接入调度。

```bash
for card in 1 2 3 4 5 6 7; do
  nohup "$pool/start-card.sh" "$card" >> "$COMFYUI_DIR/.gpu-workers/logs/card-$card.log" 2>&1 &
done
```

新增的进程独立使用输出、临时和用户目录，模型和输入文件共用。通过 `COMFY_PYTHON` 可指定 Python 可执行文件。通过 `COMFY_STATE_DIR` 可指定持久盘上的运行目录。长期运行时，可把新增的各条 `start-card.sh N` 命令交给机器现有的进程管理器，8188 继续由镜像管理。

在调度器所在机器验证已启用的各个端口，确认 `exec_info.queue_remaining` 均可读取。配有鉴权的 GPU 入口在 curl 中加上对应的 Authorization 请求头。使用私网地址或已有鉴权代理，并在优云的网络规则里限定端口访问范围。ComfyUI 的 `--listen` 只设置监听地址。

```bash
for port in {8188..8195}; do
  curl --fail --max-time 3 "http://10.0.0.21:$port/prompt"
done
```

## 2. 部署一个调度进程

使用 Node.js 22.13 或更新版本（提供内置 node:sqlite）。在能访问各 GPU 的服务器上创建 `workers.json`。每个 IP 默认展开为四个端口，默认支持图片和配音。八卡机器显式指定八个端口，如下例所示。个别机器只装一种模型时，可指定 `"kinds":["image"]` 或 `"kinds":["voice"]`。可用 `"ports":[8188,8189]` 指定端口子集，或按不同能力拆成多个互不重叠的端口组。

```json
[
  {"host":"10.0.0.21","ports":[8188,8189,8190,8191,8192,8193,8194,8195]}
]
```

让进程环境中的 `GPU_SCHEDULER_TOKEN` 取现有 n8n 生图和配音 HTTP Bearer 凭据的值。若各 GPU 入口统一要求 Bearer 凭据，另将它配置在调度器的 `COMFYUI_BEARER_TOKEN` 中。凭据通过部署环境注入。以下命令从本目录执行，监听调度服务器自己的内网地址。队列默认保存于当前目录的 gpu-queue.sqlite，可用 GPU_QUEUE_DB 指定持久盘上的绝对路径。重启时继续使用同一数据库。

```bash
LISTEN_HOST=10.0.0.10 PORT=8199 node server.mjs ./workers.json
```

从 n8n 可访问的网络检查服务。返回的 `online` 表示最近探测结果，`load` 包含运行、排队和正在提交的任务。

```bash
curl --fail -H "Authorization: Bearer $GPU_SCHEDULER_TOKEN" http://10.0.0.10:8199/health
```

已配置端口上下线会自动生效。新增 IP 后更新清单并重启这一个调度进程。固定 IP、端口和磁盘目录应保留到相关任务取件完成。原生 ComfyUI 的任务历史依赖 GPU 进程存活，GPU 主机故障后，已经提交的任务需核对状态再重跑。

## 3. 接入现有 n8n

先导出线上同名工作流，保留原版本。按仓库 `n8n/` 下的相对文件名放入源目录，用 `--source` 指向该目录，避免覆盖线上新增的模型和提示词。省略这个选项时读取仓库版本。

```bash
python3 workflows.py http://10.0.0.10:8199 ./pool-workflows --source ./current-n8n-exports
```

生成器覆盖目前 19 个直接访问 GPU 的启用工作流。先将 `ai-task-status` 和 `ai-comfyui-view` 导入对应的原工作流并发布。这两个入口会将旧编号和旧文件名转回原 GPU。随后更新生图、课程概览、绘本、分镜、人物、配音、背景音乐、整曲及视频子流程。主流程调用这些子流程时自动使用统一调度。在对应的原工作流内导入，保留 webhook 路径及工作流 ID，并检查原有 Bearer 凭据已经绑定。配音输出继续使用 n8n 的原文件目录。切换前先检查调度器健康、凭据和各模型的工作卡。保留旧导出和旧服务到现有执行结束、结果已取回。回退时保留新编号的查询及下载入口，直至调度队列内任务完成。

部署本次后端改动后，带卡编号的新图片任务通过 n8n 查询和取文件，后端继续使用原有的图片持久化流程。已有单卡任务按原路径查询。

## 4. 验收

1. 用真实账号同时提交四张相同规格的图，再提交一条配音。核对调度器 `/health`、各卡队列和后台任务结果，下载每项产物并试听配音。
2. 在测试机器暂停一个空闲端口，再提交任务。观察该端口离线、其他卡接单、恢复端口后重新参与调度。
3. 分别记录排队耗时、单卡推理耗时和文件可用时间，与原单卡比较。实际并发收益取决于机器规格、显存以及图片和配音模型切换开销。

[ComfyUI 服务端接口](https://docs.comfy.org/development/comfyui-server/comms_routes) · [优云智算端口配置](https://compshare.cn/docs/operation/gpu/firewall)


## 当前八卡机器的上线步骤

把部署包解压到 GPU 机器，在私网监听地址已核实、n8n 可以访问该地址的条件下执行 `bash start-scheduler.sh`。默认地址 10.60.103.245:8199，可通过 LISTEN_HOST 和 PORT 调整。按终端提示输入现有 ComfyUI 的 HTTP Bearer 凭据值。脚本会探测本机八个端口，选择回环或内网连接，首次生成 workers.json，并列出鉴权探测结果。视频工作流沿用已配置视频模型的 117.50.199.231:8188。公网接入请使用已有 HTTPS 代理和访问控制。长期运行可用原服务管理器启动相同的 node 命令；队列数据库及固定端口地址需持久保留。

部署前从 n8n 网络验收 /health，八张图片卡和独立视频卡分别核实。对于同一台机器的不同机型或镜像，可在 workers.json 按端口设置 image、voice、music、video 能力。切换后先用瑜伽和绘本各提交一个小批次，核对 waiting、文件下载和画面分辨率；再验证配音、整曲转写及带上传素材的视频。图像上传的文件名携带来源，后续读取上传文件或整曲输出的任务回到该卡。调度器重启时，已排队的任务继续派发；提交回执不确定的任务记录为错误，操作员核对 GPU 后决定是否重试。

## 5. 开机自启

同目录下的 [boot.sh](boot.sh) 为幂等开机引导脚本，可安全重复执行：先加载凭据文件，再等待镜像自带的 `8188` 就绪（最多 10 分钟），随后按 `nvidia-smi -L` 卡数自动拉起 `1..N-1` 卡，最后在调度器未在线时调用 `start-scheduler.sh`，日志追加写入 `boot.log`。

### 5.1 创建凭据文件（必须先做）

在 GPU 机器上创建 `/root/.gpu-scheduler.env`（仅 root 可读），写入现有的 ComfyUI Bearer 凭据：

```bash
cat <<'EOF' > /root/.gpu-scheduler.env
GPU_SCHEDULER_TOKEN='你的ComfyUI_Bearer令牌'
# 如需覆盖默认监听地址或目录，可取消下面注释并修改：
# LISTEN_HOST=10.60.103.245
# PORT=8199
# COMFYUI_DIR=/root/ComfyUI
EOF
chmod 600 /root/.gpu-scheduler.env
```

> 提示：令牌中含 `$`、空格等特殊字符时必须用单引号包裹，否则会被 shell 当成变量展开。

### 5.2 判断运行环境并配置自启

先在 GPU 机器上判断 1 号进程是否为 systemd：

```bash
ps -p 1 -o comm=
```

#### 情况 A：输出为 `systemd`（标准虚拟机 / 云主机）

创建 `/etc/systemd/system/comfy-pool.service`（将其中的 `/opt/wellbeing/deploy/comfy-pool` 替换为实际目录）：

```ini
[Unit]
Description=ComfyUI Multi-GPU Workers and Scheduler
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/bash /opt/wellbeing/deploy/comfy-pool/boot.sh

[Install]
WantedBy=multi-user.target
```

启用并测试：

```bash
systemctl daemon-reload
systemctl enable --now comfy-pool.service
```

#### 情况 B：输出不是 `systemd`（容器环境，如优云智算镜像）

容器环境通常没有 `systemd`，可使用以下任一方式：

1. **优先使用云平台控制台的「启动脚本 / 开机命令」**：填入 `bash /opt/wellbeing/deploy/comfy-pool/boot.sh`（按实际路径调整）。
2. **或使用 `crontab` 的 `@reboot`**（需确认容器内 cron 守护进程会随实例启动）：
   ```bash
   (crontab -l 2>/dev/null; echo "@reboot sleep 30 && bash /opt/wellbeing/deploy/comfy-pool/boot.sh") | crontab -
   ```

### 5.3 重启后验证

实例重启后，检查引导日志并通过 `/health` 确认每张卡均为「在线」：

```bash
tail -n 30 /opt/wellbeing/deploy/comfy-pool/boot.log
source /root/.gpu-scheduler.env
curl -s -H "Authorization: Bearer $GPU_SCHEDULER_TOKEN" "http://${LISTEN_HOST:-10.60.103.245}:${PORT:-8199}/health"
```

### 5.4 开机预热

`boot.sh` 在调度器上线后会自动调用同目录的 [warmup.py](warmup.py)，并行在每张卡（`8188` 起）依次预热 **Z-Image**（512×512、1 步、CFG 1）与 **IndexTTS2**（短句合成，`unload_model: false`），消除重启后首张生图多等约 40s、首次配音多等约 77s 的冷启动耗时。每张卡并行处理，通常耗时 **1–2 分钟**。

- **部署**：将 [boot.sh](boot.sh) 与 [warmup.py](warmup.py) 放到同一目录（如 `/root/wellbeing-gpu-pool-20261207/`）。
- **手动单独运行**：
  ```bash
  python3 /root/wellbeing-gpu-pool-20261207/warmup.py
  ```
- **可选环境变量开关**：
  - `SKIP_WARMUP=1`：跳过 `boot.sh` 中的自动预热。
  - `WARMUP_TTS=0`：仅预热 Z-Image，跳过 IndexTTS2 预热。
- **注意**：预热任务直接提交到各卡的 ComfyUI `127.0.0.1:8188+i`（不经过调度器），若预热期间恰好有线上请求到达，该卡上的线上请求会排队等待几秒至数十秒。
