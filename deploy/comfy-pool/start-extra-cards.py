"""Start additional card-bound ComfyUI processes using the running 8188 Python environment."""
import argparse
import fcntl
import http.client
import ipaddress
import os
from pathlib import Path
import subprocess
import sys
import time


def option(args, name, default=None):
    for i, arg in enumerate(args):
        if arg.startswith(name + "="):
            return arg.partition("=")[2]
        if arg == name and i + 1 < len(args):
            return args[i + 1]
    return default


def instances(main):
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            args = [os.fsdecode(x) for x in (proc / "cmdline").read_bytes().split(b"\0") if x]
            cwd = (proc / "cwd").resolve(strict=True)
            if not any(Path(arg).name == "main.py" and (cwd / arg).resolve() == main for arg in args):
                continue
            yield proc, args, cwd
        except (OSError, RuntimeError):
            continue


def listening():
    ports = set()
    for table in (Path("/proc/net/tcp"), Path("/proc/net/tcp6")):
        if table.exists():
            for row in table.read_text().splitlines()[1:]:
                fields = row.split()
                if fields[3] == "0A":
                    ports.add(int(fields[1].split(":")[1], 16))
    return ports


def worker_args(args, port, address, state):
    replaced = {"--listen", "--port", "--cuda-device", "--default-device", "--output-directory",
                "--user-directory", "--temp-directory", "--database-url"}
    result = []
    i = 0
    while i < len(args):
        arg = args[i]
        flag = arg.partition("=")[0]
        if flag in replaced:
            if "=" not in arg and i + 1 < len(args) and not args[i + 1].startswith("--"):
                i += 1
        else:
            result.append(arg)
        i += 1
    result.extend(["--listen", address, "--port", str(port)])
    for name in ("output", "user", "temp"):
        (state / name).mkdir(parents=True, exist_ok=True)
        result.extend(["--" + name + "-directory", str(state / name)])
    if option(args, "--database-url"):
        result.extend(["--database-url", "sqlite:///" + str(state / "user" / "comfyui.db")])
    return result


def wait_for_worker(process, address, port, log_path):
    host = {"0.0.0.0": "127.0.0.1", "::": "::1"}.get(address, address)
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        if process.poll() is not None:
            sys.exit(f"{port} 启动退出，请查看 {log_path}")
        conn = http.client.HTTPConnection(host, port, timeout=2)
        try:
            conn.request("GET", "/prompt")
            status = conn.getresponse().status
            if status in (200, 401, 403):
                print(f"{port} 已响应 HTTP {status}，PID {process.pid}", flush=True)
                return
        except (OSError, http.client.HTTPException):
            pass
        finally:
            conn.close()
        time.sleep(1)
    sys.exit(f"{port} 仍未就绪，请查看 {log_path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--comfy-dir", type=Path, default=Path("/root/ComfyUI"))
    parser.add_argument("--listen", default="127.0.0.1", type=lambda value: str(ipaddress.ip_address(value)))
    parser.add_argument("--cards", nargs="+", type=int, required=True, choices=range(1, 8))
    args = parser.parse_args()
    script = (args.comfy_dir / "main.py").resolve()
    state_root = script.parent / ".gpu-workers"
    state_root.mkdir(parents=True, exist_ok=True)
    with (state_root / ".start.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        running = list(instances(script))
        sources = [(proc, argv, cwd) for proc, argv, cwd in running
                   if option(argv, "--port", "8188") == "8188"]
        if len(sources) != 1 or 8188 not in listening():
            sys.exit(f"请确认 {script} 的 8188 实例正在运行")
        proc, argv, cwd = sources[0]
        items = (proc / "environ").read_bytes().split(b"\0")
        env = dict(os.fsdecode(item).split("=", 1) for item in items if b"=" in item)
        rows = subprocess.check_output(["nvidia-smi", "--query-gpu=index,uuid", "--format=csv,noheader"], text=True)
        uuids = {int(index): uuid.strip() for index, uuid in (row.split(",") for row in rows.splitlines())}
        if not set(args.cards) <= uuids.keys():
            sys.exit("部分卡号未出现在 nvidia-smi 的可见设备内")
        ports = listening() | {int(option(a, "--port", "8188")) for _, a, _ in running}
        for card in dict.fromkeys(args.cards):
            port = 8188 + card
            if port in ports:
                print(f"{port} 已被使用，跳过")
                continue
            state = state_root / f"card-{card}"
            command = worker_args(argv, port, args.listen, state)
            log_path = state / "startup.log"
            with log_path.open("ab") as log:
                process = subprocess.Popen(command, cwd=cwd, env={**env, "CUDA_VISIBLE_DEVICES": uuids[card]},
                                           stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
            ports.add(port)
            wait_for_worker(process, args.listen, port, log_path)


if __name__ == "__main__":
    main()
