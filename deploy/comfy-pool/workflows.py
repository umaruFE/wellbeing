"""Generate n8n import files from the project's exports or the operator's current exports."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

IMAGES = [
    "图片/ai-image-generation.json", "图片/AI自由生图.json", "图片/ai-single-ip-character.json",
    "PPT/绘本批量生成.json", "绘本RAG/04_Generate_Page_Image_ComfyUI.json",
]
VOICE = "图片/🦅单人视频-生成配音-Webhook.json"
HISTORY = "图片/ai-task-status.json"
VIEW = "图片/ai-comfyui-view.json"


OVERVIEWS = ["概览/课程概览生成.json", "概览/重新生成课程概览图.json"]
SONG = "音乐/gene-music-full-song.json"
DIRECT = {
    "视频/🐓单人Lora-生成分镜图片.json": "storyboard",
    "视频/🐓单人视频-生成分镜图片.json": "storyboard",
    "视频/🪿单人视频-生成人物.json": "character",
    "视频/🦆单人视频-生成视频片段.json": "video",
    "视频/🦆单人视频-生成视频-量化.json": "video",
    "视频/🦅单人视频-生成配音.json": "voice",
    "图片/🪿单人视频-生成背景音乐-webhook.json": "music",
    "视频/🪿单人视频-生成背景音乐.json": "music",
}
SOURCES = [HISTORY, VIEW, *IMAGES, VOICE, *OVERVIEWS, *DIRECT, SONG]


def route_candidates(w, base):
    nodes = w["nodes"]
    candidate = next(n for n in nodes if "GPU 候选列表" in n["name"] or n["name"] == "GPU Candidate List")
    probe = next(n for n in nodes if "探测 GPU" in n["name"] or n["name"] == "Probe GPU")
    summary = next(n for n in nodes if "汇总存活 GPU" in n["name"] or n["name"] == "Summarize Alive GPUs")
    # Retain the summary node name and position: downstream expressions may refer to it directly.
    summary["parameters"]["jsCode"] = f"return [{{ json: {{ aliveGpuUrls: [{json.dumps(base)}], aliveCount: 1 }} }}];"
    removed = {candidate["name"], probe["name"]}
    w["nodes"] = [n for n in nodes if n["name"] not in removed]
    for name in removed:
        del w["connections"][name]
    for channels in w["connections"].values():
        for branches in channels.values():
            for edges in branches:
                for edge in edges:
                    if edge["node"] == candidate["name"]:
                        edge["node"] = summary["name"]



def enable_image(w, base, lane):
    route_candidates(w, base)
    nodes = w["nodes"]
    submit = next(n for n in nodes if n["parameters"].get("method") == "POST"
                  and n["parameters"].get("url", "").endswith("/prompt"))
    if lane == "shared-image":
        # Older application builds send the yoga-specific exclusion list without the group tag.
        submit["parameters"]["url"] = (
            "={{ (() => { const b=$('📥 Webhook 接收').first().json.body; "
            "const yoga=b.scheduling_group==='yoga' || (b.name==='bg' && (b.negative_prompt||'').includes('yoga demonstration')); "
            "return " + json.dumps(base) + " + (yoga ? '/yoga/prompt' : '/image/prompt'); })() }}"
        )
    else:
        submit["parameters"]["url"] = f"{base}/{lane}/prompt"
    for n in nodes:
        if n["name"] == "📌 提取任务ID":
            code = n["parameters"]["jsCode"]
            # Free-image export previously read the origin from ComfyUI's submission response.
            n["parameters"]["jsCode"] = code.replace("$input.first()?.json?.comfyui_url || ''",
                                                     "$('🎨 准备生成参数').first().json.comfyui_url")


def legacy_origin(node, suffix):
    value = node["parameters"]["url"].lstrip("=")
    match = re.match(r"(https?://[^/{}\s]+)" + re.escape(suffix), value)
    if not match:
        raise ValueError(f"Inspect the existing URL on node {node['name']} before converting")
    return json.dumps(match.group(1))


def route_direct(w, base, lane):
    if any("候选列表" in n["name"] for n in w["nodes"]):
        route_candidates(w, base)
    for n in w["nodes"]:
        p = n["parameters"]
        url = str(p.get("url", ""))
        if not n["type"].endswith("httpRequest"):
            continue
        if "/upload/image" in url:
            p["url"] = f"{base}/{lane}/upload/image"
        elif "/prompt" in url:
            p["url"] = f"{base}/{lane}/prompt"
            if "量化" in w["name"] and "Asset_Poppy_00052_.png" in p.get("jsonBody", ""):
                p["jsonBody"] = p["jsonBody"].replace("Asset_Poppy_00052_.png", "{{ $json.name }}")
        elif "/history/" in url:
            refs = re.findall(r"\$\('([^']+)'\)\.item\.json\.prompt_id", url)
            if len(refs) != 1:
                raise ValueError(f"Unknown history reference: {n['name']}")
            p["url"] = "=" + base + "/history/{{ $('" + refs[0] + "').item.json.prompt_id }}"
        elif "/view" in url:
            p["url"] = base + "/view"
    if "量化" in w["name"]:
        nodes = {n["name"]: n["parameters"] for n in w["nodes"]}
        fields = nodes["Edit Fields1"]["assignments"]["assignments"]
        if "outputs[21].gifs" in fields[0]["value"] and '"class_type": "SaveVideo"' in nodes["请求视频生成"]["jsonBody"]:
            # The active graph writes a native SaveVideo, while the old return
            # node still reads an earlier VHS node and loses the video subfolder.
            value = ("Object.values(Object.values($json)[0].outputs).flatMap(o=>Object.values(o))"
                     ".flat().find(f=>f?.filename && /\\.(mp4|webm|mov|mkv)$/i.test(f.filename))")
            fields[0]["value"] = "={{ (" + value + ").filename }}"
            fields.append({"name":"subfolder","type":"string","value":"={{ (" + value + ").subfolder || '' }}"})
            nodes["获取视频"]["queryParameters"]["parameters"].append({"name":"subfolder","value":"={{ $json.subfolder }}"})
    for n in w["nodes"]:
        # Older workhorses expect an item even when ComfyUI has no history yet.
        if n["type"].endswith(".if"):
            for c in n["parameters"].get("conditions", {}).get("conditions", []):
                if "$json.values()[0].status.status_str" in str(c.get("leftValue", "")):
                    c["leftValue"] = ("={{ (() => { const s=Object.values($json)[0]?.status; "
                                      "if (s?.status_str === 'error') throw new Error(s.error || 'GPU 生成失败'); "
                                      "return s?.status_str || 'pending'; })() }}")


def route_overview(w, base, n8n_url):
    enable_image(w, base, "overview")
    node = next(n for n in w["nodes"] if n["name"] == "等待图片完成")
    # This Code node has no Bearer credential. Poll the same authenticated-GPU
    # webhook used by the application; its result URL is usable by the browser.
    keep = "courseOverview: $('构建图片工作流').first().json.courseOverview, " if "courseOverview:" in node["parameters"]["jsCode"] else ""
    node["parameters"]["jsCode"] = (
        "const id = $input.first().json.prompt_id;\n"
        "for (let i = 0; i < 600; i++) {\n"
        "  await new Promise(resolve => setTimeout(resolve, 3000));\n"
        "  let state;\n"
        "  try { state = await this.helpers.httpRequest({ method:'POST', url:"
        + json.dumps(n8n_url + "/webhook/ai-task-status")
        + ", body:{executionId:id,workflowType:'image'}, json:true, timeout:15000 }); } catch { continue; }\n"
        "  if (state.status === 'completed' && state.url) return {" + keep + "themeImageUrl:state.url};\n"
        "  if (state.status === 'error') return {" + keep + "themeImageUrl:null,error:state.error};\n"
        "}\nreturn {" + keep + "themeImageUrl:null,error:'图片生成超时'};"
    )


def route_song(w, base):
    nodes = {n["name"]: n["parameters"] for n in w["nodes"]}
    config = nodes["配置与构建ComfyUI API图"]
    config["jsCode"], count = re.subn(r"(comfyUrl:\s*)'https?://[^']+'", lambda m: m[1] + repr(base), config["jsCode"], count=1)
    if count != 1:
        raise ValueError("Unknown song workflow configuration")
    for name in ["提交ComfyUI整曲任务", "提交歌词转写任务"]:
        nodes[name]["url"] = base + "/song/prompt"
    # The split node creates several files; route these by the transcription receipt.
    split = nodes["展开转写资源"]
    old = "'/view?filename='"
    if old not in split["jsCode"]:
        raise ValueError("Unknown song segment view URL")
    split["jsCode"] = split["jsCode"].replace(old, "'/view?job='+encodeURIComponent($('记录转写任务').first().json.promptId)+'&filename='")


def convert(w, source, base, n8n_url):
    nodes = {n["name"]: n for n in w["nodes"]}
    if source in IMAGES:
        lane = {IMAGES[0]: "shared-image", IMAGES[1]: "image", IMAGES[2]: "character"}.get(source, "picturebook")
        enable_image(w, base, lane)
        if source == "绘本RAG/04_Generate_Page_Image_ComfyUI.json":
            prep = nodes["Prepare ComfyUI Payload"]["parameters"]
            prep["jsCode"] = prep["jsCode"].replace(
                "body.unetName || 'z_image_turbo_bf16.safetensors'",
                "body.unetName || 'z_image_turbo/z_image_turbo_bf16.safetensors'")
    elif source in OVERVIEWS:
        route_overview(w, base, n8n_url)
    elif source in DIRECT:
        route_direct(w, base, DIRECT[source])
    elif source == SONG:
        route_song(w, base)
    elif source == VOICE:
        nodes["请求生成配音"]["parameters"]["url"] = base + "/voice/prompt"
        nodes["检查是否完成"]["parameters"]["url"] = "=" + base + "/history/{{ $('请求生成配音').item.json.prompt_id }}"
        nodes["获取音频资源"]["parameters"]["url"] = base + "/view"
        nodes["Wait2"]["parameters"].update({"amount": 2, "unit": "seconds"})
        # A queued prompt has an empty history. Stop polling on a terminal GPU error.
        state = nodes["If4"]["parameters"]["conditions"]["conditions"][0]
        state["leftValue"] = ("={{ (() => { const status = Object.values($json)[0]?.status?.status_str; "
                              "if (['error', 'failed'].includes(status)) throw new Error('配音生成失败'); "
                              "return status || 'pending'; })() }}")
        name = "$('Edit Fields2').item.json.filename"
        nodes["Read/Write Files from Disk"]["parameters"]["fileName"] = "=/home/node/files/{{ " + name + " }}"
        file_url = nodes["Edit Fields"]["parameters"]["assignments"]["assignments"][0]
        file_url["value"] = file_url["value"].replace("$('Read/Write Files from Disk').item.json.filename", name)
    elif source == HISTORY:
        node = nodes["查询 ComfyUI 历史"]
        old = legacy_origin(node, "/history/")
        node["parameters"]["url"] = ("={{ (/^(?:gpu_[0-9a-f]{16}__|pool_[0-9a-f-]{36}$)/.test($json.body.executionId) ? "
                                     + json.dumps(base) + " : " + old
                                     + ") + '/history/' + encodeURIComponent($json.body.executionId) }}")
    elif source == VIEW:
        node = nodes["获取 ComfyUI 图片"]
        old = legacy_origin(node, "/view")
        node["parameters"]["url"] = ("={{ (/^gpu_[0-9a-f]{16}__/.test($json.query.filename) ? "
                                     + json.dumps(base) + " : " + old + ") + '/view' }}")
    # Do not import a stale activeVersion snapshot containing the single-GPU workflow.
    return {k: w[k] for k in ("id", "name", "nodes", "connections", "settings") if k in w}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scheduler_url")
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[2] / "n8n")
    parser.add_argument("--n8n-url", default="http://117.50.218.161:5678", help="n8n origin for internal status webhooks")
    args = parser.parse_args()
    base = args.scheduler_url.rstrip("/")
    u = urlsplit(base)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password or u.path or u.query or u.fragment:
        parser.error("Use a scheduler origin such as http://10.0.0.2:8199")
    if args.output.resolve() == args.source.resolve():
        parser.error("Use a separate output directory")
    converted = []
    for source in SOURCES:
        workflow = json.loads((args.source / source).read_text())
        if isinstance(workflow, list):
            workflow, = workflow
        converted.append((source, convert(workflow, source, base, args.n8n_url.rstrip("/"))))
    for source, workflow in converted:
        target = args.output / source
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_text(json.dumps(workflow, ensure_ascii=False, indent=2) + "\n")
        print(target)


if __name__ == "__main__":
    main()
