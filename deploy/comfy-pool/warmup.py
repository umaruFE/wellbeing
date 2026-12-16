#!/usr/bin/env python3
"""Warm up Z-Image and IndexTTS2 models on each local ComfyUI card after boot."""

import http.client
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

ZIMAGE_GRAPH = {
    "1": {
        "inputs": {"unet_name": "z_image_turbo/z_image_turbo_bf16.safetensors", "weight_dtype": "default"},
        "class_type": "UNETLoader",
    },
    "2": {
        "inputs": {"vae_name": "ae.safetensors"},
        "class_type": "VAELoader",
    },
    "3": {
        "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "lumina2", "device": "default"},
        "class_type": "CLIPLoader",
    },
    "4": {
        "inputs": {"shift": 3, "model": ["1", 0]},
        "class_type": "ModelSamplingAuraFlow",
    },
    "5": {
        "inputs": {"width": 512, "height": 512, "batch_size": 1},
        "class_type": "EmptySD3LatentImage",
    },
    "6": {
        "inputs": {"text": "warmup", "clip": ["3", 0]},
        "class_type": "CLIPTextEncode",
    },
    "7": {
        "inputs": {"text": "", "clip": ["3", 0]},
        "class_type": "CLIPTextEncode",
    },
    "8": {
        "inputs": {
            "seed": 1,
            "steps": 1,
            "cfg": 1,
            "sampler_name": "euler",
            "scheduler": "simple",
            "denoise": 1,
            "model": ["4", 0],
            "positive": ["6", 0],
            "negative": ["7", 0],
            "latent_image": ["5", 0],
        },
        "class_type": "KSampler",
    },
    "9": {
        "inputs": {"samples": ["8", 0], "vae": ["2", 0]},
        "class_type": "VAEDecode",
    },
    "10": {
        "inputs": {"filename_prefix": "warmup", "images": ["9", 0]},
        "class_type": "SaveImage",
    },
}

TTS_GRAPH = {
    "1": {
        "inputs": {
            "top_k": 30,
            "top_p": 0.8,
            "temperature": 0.8,
            "num_beams": 3,
            "max_mel_tokens": 1500,
            "max_text_tokens_per_sentence": 120,
            "custom_cuda_kernel": False,
            "deepspeed": True,
            "unload_model": False,
            "emo_alpha": 1,
            "emo_vector": "",
            "use_emo_text": False,
            "emo_text": "",
            "use_random": False,
            "emo_alpha_s2": 1.0000000000000002,
            "emo_vector_s2": "",
            "use_emo_text_s2": False,
            "emo_text_s2": "",
            "use_random_s2": False,
            "audio": ["9", 0],
            "text": ["6", 0],
        },
        "class_type": "IndexTTS2Run",
        "_meta": {"title": "IndexTTS2 Run"},
    },
    "6": {
        "inputs": {"text": "你好，预热。"},
        "class_type": "Text Multiline",
        "_meta": {"title": "多行文本"},
    },
    "9": {
        "inputs": {
            "audio": "voice/可爱儿童女声.flac",
            "audioUI": "/api/view?filename=%E6%90%9E%E7%AC%91%E5%A4%A7%E7%88%B7.flac&type=input&subfolder=&rand=0.6831432869771068",
        },
        "class_type": "LoadAudio",
        "_meta": {"title": "Load Audio"},
    },
    "14": {
        "inputs": {
            "filename_prefix": "audio/warmup",
            "audioUI": "/api/view?filename=ComfyUI_00003_.flac&type=output&subfolder=audio&rand=0.1234567890123456",
            "audio": ["1", 0],
        },
        "class_type": "SaveAudio",
        "_meta": {"title": "Save Audio (FLAC)"},
    },
}

PRINT_LOCK = threading.Lock()


def log(msg):
    with PRINT_LOCK:
        print(msg, flush=True)


def parse_env_file(path):
    """Parse KEY=VALUE pairs safely without shell expansion (preserves '$' in tokens)."""
    values = {}
    if not os.path.isfile(path):
        return values
    with open(path, "r", encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[7:].strip()
            if "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and ((val[0] == "'" and val[-1] == "'") or (val[0] == '"' and val[-1] == '"')):
                val = val[1:-1]
            values[key] = val
    return values


def resolve_token():
    for name in ("COMFYUI_BEARER_TOKEN", "GPU_SCHEDULER_TOKEN"):
        val = os.environ.get(name)
        if val:
            return val
    env_path = os.environ.get("GPU_SCHEDULER_ENV_FILE", "/root/.gpu-scheduler.env")
    parsed = parse_env_file(env_path)
    return parsed.get("COMFYUI_BEARER_TOKEN") or parsed.get("GPU_SCHEDULER_TOKEN") or ""


def discover_ports(headers):
    try:
        out = subprocess.check_output(["nvidia-smi", "-L"], text=True, stderr=subprocess.DEVNULL)
        count = len([line for line in out.splitlines() if line.strip()])
        if count > 0:
            return [8188 + i for i in range(count)]
    except (OSError, subprocess.CalledProcessError):
        pass

    ports = []
    for port in range(8188, 8196):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", "/prompt", headers=headers)
            if conn.getresponse().status in (200, 401, 403):
                ports.append(port)
        except (OSError, http.client.HTTPException):
            pass
        finally:
            conn.close()
    return ports


def run_task(port, name, graph, headers, timeout_s=300):
    t0 = time.monotonic()
    req_headers = {"Content-Type": "application/json", **headers}
    body = json.dumps({"prompt": graph}).encode("utf-8")
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}/prompt",
        data=body,
        headers=req_headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            res = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")[:200]
        dt = time.monotonic() - t0
        log(f"[{port}] {name} FAIL HTTP {e.code} {err_body} ({dt:.1f}s)")
        return False
    except Exception as e:
        dt = time.monotonic() - t0
        log(f"[{port}] {name} FAIL submit error: {e} ({dt:.1f}s)")
        return False

    if res.get("node_errors"):
        dt = time.monotonic() - t0
        log(f"[{port}] {name} FAIL node_errors: {str(res['node_errors'])[:200]} ({dt:.1f}s)")
        return False

    prompt_id = res.get("prompt_id")
    if not prompt_id:
        dt = time.monotonic() - t0
        log(f"[{port}] {name} FAIL missing prompt_id: {str(res)[:200]} ({dt:.1f}s)")
        return False

    while time.monotonic() - t0 < timeout_s:
        time.sleep(2)
        hist_req = urllib.request.Request(
            f"http://127.0.0.1:{port}/history/{prompt_id}",
            headers=headers,
        )
        try:
            with urllib.request.urlopen(hist_req, timeout=15) as resp:
                hist = json.loads(resp.read().decode("utf-8"))
        except Exception:
            continue

        entry = hist.get(prompt_id)
        if not entry:
            continue
        status = entry.get("status") or {}
        state = status.get("status_str")
        if state in ("error", "failed"):
            dt = time.monotonic() - t0
            msgs = status.get("messages") or status.get("error") or state
            log(f"[{port}] {name} FAIL execution {str(msgs)[:200]} ({dt:.1f}s)")
            return False
        if state == "success" or status.get("completed") is True:
            dt = time.monotonic() - t0
            log(f"[{port}] {name} OK {dt:.1f}s")
            return True

    dt = time.monotonic() - t0
    log(f"[{port}] {name} FAIL timeout>{timeout_s}s ({dt:.1f}s)")
    return False


def main():
    token = resolve_token()
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    ports = discover_ports(headers)
    if not ports:
        log("Warmup FAIL: no local ComfyUI ports found")
        return 1

    run_tts = os.environ.get("WARMUP_TTS", "1") != "0"
    tasks = [("zimage", ZIMAGE_GRAPH)]
    if run_tts:
        tasks.append(("tts", TTS_GRAPH))

    results = {}
    t_start = time.monotonic()

    def worker(port):
        port_results = []
        for name, graph in tasks:
            ok = run_task(port, name, graph, headers)
            port_results.append(ok)
        results[port] = port_results

    threads = [threading.Thread(target=worker, args=(p,)) for p in ports]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    total_tasks = sum(len(v) for v in results.values())
    ok_tasks = sum(sum(1 for x in v if x) for v in results.values())
    elapsed = time.monotonic() - t_start
    log(f"Warmup summary: {ok_tasks}/{total_tasks} succeeded across ports {ports} in {elapsed:.1f}s")
    return 0 if ok_tasks == total_tasks else 1


if __name__ == "__main__":
    sys.exit(main())
