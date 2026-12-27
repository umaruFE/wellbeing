# 星光录音棚：同曲伴奏（本地后端）

AI 整曲生成与歌词切句仍由原 n8n 工作流完成。本地 `/api/creative-works/:id/music` 查询到实际整曲后，启动独立伴奏任务，使用 [Demucs](https://github.com/facebookresearch/demucs) 的 `htdemucs` 分离该整曲，并合并非人声声部。不会另行生成一首旋律不同的伴奏。

任务完成、伴奏 FTP 上传成功后，歌曲接口才返回 `completed`。等待期间返回 `pending`、`phase: backing`；页面显示伴奏处理中。失败会明确报错，重试同一个尚未完成的任务时只重新处理伴奏。

- Python 通过 `soundfile` 读写 FLAC；输出恢复到原采样率及原采样数，保持原曲时间线，包含前奏和尾奏。分离可能存在少量残留人声或音色损失，不保证完全消除人声。
- 伴奏上传生产上传服务的 `music-star-quest/audio`，数据库只存 URL 和来源、时长、采样等元数据。
- CDN 的 FLAC 暂不可读时，签名播放接口读取本地 `.music-runtime/audio` 的伴奏；整曲和句片段仍从 n8n 备用目录读取。支持字节范围与拖动。CDN 恢复后自动优先使用 CDN。
- `.music-runtime/jobs` 保存任务状态和日志；独立 Node/Python 子进程可继续运行，不依赖 Next 开发服务器热更新。每个整曲文件只启动一个分离任务。
- 详细作品与课件渲染接口重新签发当前主机的伴奏地址，页面与 HTML 均沿用 `audio.backing`。不修改或解决冲突模板。

## 本地安装

在 `api/` 下运行（当前开发机已安装）：

```sh
bash music/install-runtime.sh
```

当前验证环境为 Python 3.12、torch/torchaudio 2.7.1。若新环境没有 torch，先安装兼容版本的 torch 与 torchaudio；如已有 torch，请让 torchaudio 版本与它一致。首次运行下载官方模型约 80MB，缓存到 `.music-runtime/models`。

可配置 `MUSIC_SEPARATION_PYTHON` 指定 Python 路径，`MUSIC_RUNTIME_DIR` 指定持久化任务/音频/模型目录。尚未部署生产后端；当前范围为本地测试。

## 旋律舞者上传歌曲

支持上传 MP3、M4A、WAV、OGG、AAC、FLAC 和 WMA，文件上限 50 MB，无五分钟时长限制。WMA 由服务器读取时长，转为 MP3 保存和播放，其他格式保留原文件。后台通过 FFmpeg 解码，直接用解码后的音频按 40 秒分段运行 Demucs，去掉每段两端的重叠部分后拼接伴奏。模型分离可能留下少量人声。

部署和上传时都先检查 `IMAGEIO_FFMPEG_EXE` 指定的程序。未指定时，依次检查系统路径中的 `ffmpeg` 和虚拟环境已有的 `imageio-ffmpeg`。只要能使用 `libmp3lame` 编码，就跳过下载。自定义路径须对部署和 API 进程同时可见。

缺少可用的 FFmpeg 时，安装脚本默认依次尝试清华镜像、阿里云镜像和当前 pip 源，并按 `requirements-ffmpeg.txt` 校验安装包。设置了 `PIP_INDEX_URL` 或 `PIP_NO_INDEX` 时沿用指定配置。离线安装可将对应平台的 wheel 放进本地目录，已有其他依赖时运行 `PIP_NO_INDEX=1 PIP_FIND_LINKS=/path/to/wheels bash music/install-runtime.sh`。

使用 `N8N_API_KEY` 配置已有的语音识别服务。系统跳过长静音，分段提交人声，再将返回的歌词时间换算到原曲时间轴。逐句试听、动作编排和授课共用这组时间，原唱和伴奏都保留整首歌曲。没有识别出带时间的歌词时，教师可以按整曲使用，也可以在核对窗口选择本地 UTF-8 编码的 LRC 文件（不超过 256 KB）。每句一行，格式为 `[分:秒.百分秒]歌词`，时间递增。插入只有时间的空行可标记间奏或尾奏起点。

`/api/ai/transcribe-song` 接收上传并返回任务编号。当前按单个长期运行的 API 进程部署，任务串行处理，进程重启后需要重新上传。任务完成后才将原曲和伴奏地址、歌词及时间写入用户确认采用的草稿。

## 实际验证

`node music/verify-backing.mjs <实际FTP结果清单.json>` 用已有实际生成的音频验证分离、FTP 保存、歌曲结果、详情和课件的伴奏引用及 Range 播放，临时数据库作品和临时 n8n 工作流用完删除。

## Linux 服务器安装

在 API 的运行用户（生产为 `newstar`）下运行 `bash /home/newstar/wellbeing/api/music/install-runtime.sh`。脚本创建隔离环境、安装 CPU 版 torch/torchaudio 与 Demucs、下载模型并实际检查推理；生产部署脚本已增加该检查。Ubuntu/Debian 若提示 venv 不可用，先由服务器管理员安装 `python3-venv`。安装成功后重新生成可重试之前失败的伴奏任务。脚本也支持 `MUSIC_SEPARATION_PYTHON` 与 `MUSIC_RUNTIME_DIR`。
