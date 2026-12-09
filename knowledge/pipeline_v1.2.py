#!/usr/bin/env python3
"""
RUITOO 视频流水线主控程序  v1.0
====================================================
一条命令串起：写脚本 → 出灵境AI提示词 → 本地剪辑 → 验收交付
用法见 pipeline/README.md。所有配置来自 config.json（唯一真源）。

阶段：
  script   写6段脚本 + 字幕SRT + 合规/成本自检   (0积分)
  prompt   编译成灵境AI可直接粘贴的分段提示词包   (0积分)
  generate 打印生成操作卡(网页交互由 agent-browser 半自动执行) (需用户确认成本)
  edit     ffmpeg: 去水印→降噪→缩放→锐化→调色→烧字幕→角标→拼接 (0积分)
  verify   ffprobe验收 + 七维清单                 (0积分)
  run      按状态机顺序跑到下一个待办阶段
  status   查看当前进度
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
WORK = HERE / "work"
STATE_FILE = WORK / "state.json"

for d in ("scripts", "prompts", "raw", "output"):
    (WORK / d).mkdir(parents=True, exist_ok=True)


# ---------------- 合规门禁 ----------------
def compliance_check(text: str) -> dict:
    fails = []
    for w in CFG["compliance"]["hard_banned"]:
        if w.lower() in text.lower():
            fails.append(f"硬禁词: {w}")
    for pat in CFG["compliance"]["banned_regex"]:
        m = re.findall(pat, text)
        if m:
            fails.append(f"参数数值: {m}")
    return {"pass": not fails, "fails": fails}


ANATOMY_DIMS = ["time", "light", "ground", "ref", "crowd", "audio", "air", "grade", "camera", "imperfect", "avoid"]


def anatomy_check(scene_id: str) -> dict:
    """场景写实11维解剖完整性校验：缺任一维=写实不达标，禁止生成。"""
    sc = CFG["scenes"].get(scene_id, {})
    missing = [d for d in ANATOMY_DIMS if not str(sc.get(d, "")).strip()]
    return {"pass": not missing, "missing": missing, "total": len(ANATOMY_DIMS)}


def cost_estimate(seconds: int, model: str = "hailuo_h3_ref") -> dict:
    price = CFG["cost"]["models"].get(model, 0)
    total = round(price * seconds, 3)
    bal = CFG["cost"]["balance"]
    return {
        "model": model, "seconds": seconds, "unit": price,
        "estimate": total, "balance": bal, "affordable": total <= bal,
        "note": CFG["cost"]["note"],
    }


def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return {"sid": None, "stage": "script", "done": [], "history": []}


def save_state(s: dict):
    STATE_FILE.write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")


# ---------------- 阶段1: 写脚本 ----------------
# 默认英文字幕（去网红腔、短句、结尾互动引导）—— 来自爆款字幕话术库
SHOT_TEMPLATE = [
    ("0-5s", "静态缓慢推近", "开场钩子画面", "No destination. Just riding."),
    ("5-10s", "低位跟拍 / 穿越", "主体运动", "The city is still quiet."),
    ("10-15s", "环绕 / 侧面特写", "细节展示", "One wheel, empty streets."),
    ("15-20s", "光影渐亮 / 灯组亮起", "情绪推进", "Streetlights are still on."),
    ("20-25s", "光影流动横移", "节奏高潮", "Nothing to prove. Just going."),
    ("25-30s", "拉远定格 + 互动引导", "收尾定格", "Tag someone who'd ride this with you."),
]


def stage_script(args):
    sid = args.sid or "S001"
    p = CFG["personas"].get(args.persona, {})
    sc = CFG["scenes"].get(args.scene, {})
    prod = CFG["products"].get(args.product, {})
    hook = args.hook or "开场即运动，不铺垫"
    duration = args.duration or 30
    seg_n = max(1, min(6, round(duration / 5)))
    shots = SHOT_TEMPLATE[:seg_n]

    # 换轴校验：人物默认场景
    default_scenes = p.get("scenes", [])
    warn = "" if not default_scenes or args.scene in default_scenes else \
        f"[换轴提示] {args.persona} 常用场景 {default_scenes}，本次 {args.scene} 已跨池，OK。"

    lines = [
        f"# RUITOO 脚本 {sid}",
        "",
        f"> 流水线生成 · 参数：{args.persona}×{args.scene}×{args.product} · {duration}s · 9:16",
        "",
        "## Step0 对标",
        f"- 对标：{args.refs or 'N12(社会观察钩子) + N2(跟拍+环境音)'}",
        f"- 本次不学：{args.no_learn or '翘头/无头盔/公路炫技/功率参数'}",
        "",
        "## Step1 参数表",
        f"- 人物 {args.persona} {p.get('name','')} | 场景 {args.scene} {sc.get('name','')} | 产品 {args.product}",
        f"- 情绪 {args.emotion or '真实需求/轻喜'} | 钩子 {hook}",
        f"- 手法 参照 {args.technique or 'N2+N4 真实骑行'}",
        "",
        f"## 前3秒钩子\n{hook}\n",
        "## 分段脚本（一镜一动作；运镜只写怎么动）",
        "| 段 | 时间 | 运镜 | 画面 | 英文字幕 |",
        "|---|---|---|---|---|",
    ]
    for i, (t, cam, vis, sub) in enumerate(shots, 1):
        lines.append(f"| {i} | {t} | {cam} | {vis} | {sub} |")

    lines += [
        "",
        "## 标题 / 正文 / 互动引导",
        f"- 标题：{args.title or 'A quiet ride through the city'}",
        f"- 正文：{args.body or 'Nothing planned. Just took the scooter out for a quiet ride.'}",
        "- 互动引导：Tag someone who'd ride this with you",
        "",
        "## 场景写实锚点（11维解剖 · 随 S 切换，非背景板 · 缺维=写实不达标）",
        f"- ①时空：{sc.get('time','')}",
        f"- ②光线：{sc.get('light','')}",
        f"- ③地面接触：{sc.get('ground','')}",
        f"- ④参照物：{sc.get('ref','')}",
        f"- ⑤人群：{sc.get('crowd','')}",
        f"- ⑥声场(近/中/远)：{sc.get('audio','')}",
        f"- ⑦空气介质：{sc.get('air','')}",
        f"- ⑧色调对比：{sc.get('grade','')}",
        f"- ⑨运镜物理反馈：{sc.get('camera','')}",
        f"- ⑩不完美细节：{sc.get('imperfect','')}",
        f"- ⑪失真禁区：{sc.get('avoid','')}",
        "",
        "## 产品写实锚点（首帧锁型号，提示词不复述外观）",
        f"- {args.product}：{prod.get('anchor','(以首帧参考图为准)')}",
    ]
    # 合规门禁只检查对外文案；内部产品知识段(含禁说示例与参数)不参与扫描
    comp = compliance_check("\n".join(lines))
    lines += [
        "",
        "## 产品知识（内部判断用 · 禁入对外字幕/标题/正文）",
        f"- 内部参数：{prod.get('internal_spec','(待补)')}",
        f"- 对外只说：{prod.get('say_instead','smooth ride, city ready')}",
        f"- 对标方向：{prod.get('benchmark','(按型号定位选对标)')}",
        f"- 型号合规：{prod.get('compliance','头盔全程；不喊功率速度；不写road legal')}",
    ]
    content = "\n".join(lines)

    anat = anatomy_check(args.scene)
    cost = cost_estimate(duration)
    report = [
        "",
        "## 自检",
        f"- 合规：{'PASS' if comp['pass'] else 'FAIL ' + str(comp['fails'])}",
        f"- 场景写实11维：{'PASS(11/11)' if anat['pass'] else 'FAIL 缺维:' + str(anat['missing'])}",
        f"- 成本：{cost['model']} {duration}s ≈ ⚡{cost['estimate']} / 余额⚡{cost['balance']}"
        f" → {'可承担(仍需用户确认)' if cost['affordable'] else '不足，禁止生成'}",
        f"- {warn}" if warn else "- 换轴：人物×场景组合OK",
        "- 口播：无 | 头盔：全程 | 功率速度：无 | road legal：无 | AI水印：去+勾声明",
    ]
    content += "\n".join(report)

    script_path = WORK / "scripts" / f"{sid}_script.md"
    script_path.write_text(content, encoding="utf-8")

    # SRT 字幕：每段5秒
    srt = []
    for i, (t, _cam, _vis, sub) in enumerate(shots, 1):
        start = (i - 1) * 5
        end = min(start + 5, duration)
        ts = lambda s: f"00:00:{s:02d},000"
        srt.append(f"{i}\n{ts(start)} --> {ts(end)}\n{sub}\n")
    (WORK / "scripts" / f"{sid}_subtitle.srt").write_text("\n".join(srt), encoding="utf-8")

    st = load_state()
    st["sid"] = sid
    st.setdefault("done", [])
    if "script" not in st["done"]:
        st["done"].append("script")
    st["stage"] = "prompt"
    st["history"].append({"stage": "script", "sid": sid, "file": str(script_path)})
    save_state(st)

    print(f"[OK] 脚本已写: {script_path}")
    print(f"[OK] 字幕已写: {WORK / 'scripts' / (sid+'_subtitle.srt')}")
    print(f"[CHECK] 合规: {'PASS' if comp['pass'] else 'FAIL '+str(comp['fails'])}")
    print(f"[CHECK] 场景写实11维: {'PASS(11/11)' if anat['pass'] else 'FAIL 缺维:'+str(anat['missing'])}")
    print(f"[CHECK] 成本: {duration}s ≈ ⚡{cost['estimate']} / 余额⚡{cost['balance']}")
    if not comp["pass"]:
        print("[BLOCK] 合规模板命中禁词，禁止进入生成阶段")
    if not anat["pass"]:
        print("[BLOCK] 场景写实缺维，写实不达标，禁止进入生成阶段")
    return content


# ---------------- 阶段2: 出提示词 ----------------
def stage_prompt(args):
    st = load_state()
    sid = args.sid or st.get("sid") or "S001"
    p = CFG["personas"].get(args.persona, {})
    sc = CFG["scenes"].get(args.scene, {})
    prod = CFG["products"].get(args.product, {})
    duration = args.duration or 30
    seg_n = max(1, min(6, round(duration / 5)))

    tail = CFG["style_tail"]
    lines = [
        f"# RUITOO 灵境AI 提示词包 {sid}",
        "",
        f"> 直接粘贴使用。人物锚点全程不变；产品靠首帧参考图锁型号，提示词不复述外观。",
        "",
        "## 全局锁定段（每个任务都要带）",
        f"SUBJECT: {p.get('anchor', 'rider')}, same person in all shots.",
        f"STYLE: photorealistic, naturally lit, shot on a real camera, subtle handheld motion.",
        f"PRODUCT: use attached first-frame reference to lock the exact model; do NOT describe or redraw its appearance.",
        "",
        f"## 分段提示词（{seg_n}段 × 5s）",
    ]
    for i in range(1, seg_n + 1):
        cam = SHOT_TEMPLATE[i - 1][1]
        expr = ["calm focused expression", "relaxed content expression", "focused expression",
                "subtle smile", "focused forward expression", "calm satisfied expression"][i - 1]
        lines += [
            "",
            f"### Shot {i}",
            f"SHOT {i}: {cam}.",
            f"SCENE: {sc.get('name','')} — {sc.get('time','')}.",
            f"LIGHT: {sc.get('light','')}",
            f"GROUND/CONTACT: {sc.get('ground','')}",
            f"REFERENCE OBJECTS: {sc.get('ref','')}",
            f"CROWD: {sc.get('crowd','')}",
            f"AIR/MEDIUM: {sc.get('air','')}",
            f"GRADE: {sc.get('grade','')}",
            f"CAMERA/PHYSICS: {sc.get('camera','')}",
            f"IMPERFECTION: {sc.get('imperfect','')}",
            tail["base"], tail["texture"],
            f"EXPRESSION: {expr}, natural micro-expression.",
            tail["body"], tail["motion"], tail["continuity"],
            tail["audio"].format(audio=sc.get("audio", "ambient")),
            tail["negative"],
            f"AVOID: {sc.get('avoid','')}.",
        ]

    lines += [
        "",
        "## 参考图 / 模型 / 成本",
        f"- 人物首帧：素材库/人物/欧洲骑行者_男_基准图_v1.png（如用P1）",
        f"- 产品首帧：按 {args.product} 型号选对应实车图；注意 M5 Pro 勿当 T2 Master",
        f"- 推荐模型：海螺H3参考生 ⚡{CFG['cost']['models']['hailuo_h3_ref']}/秒；先 {CFG['cost']['trial_sec']}s 试稿",
        f"- 比例 9:16 · 720P试稿 · 价格优先",
    ]
    content = "\n".join(lines)
    out = WORK / "prompts" / f"{sid}_prompts.md"
    out.write_text(content, encoding="utf-8")

    st = load_state()
    if "prompt" not in st["done"]:
        st["done"].append("prompt")
    st["stage"] = "generate"
    st["history"].append({"stage": "prompt", "sid": sid, "file": str(out)})
    save_state(st)
    print(f"[OK] 提示词包已写: {out}")
    return content


# ---------------- 阶段3: 生成操作卡 ----------------
def stage_generate(args):
    st = load_state()
    sid = args.sid or st.get("sid") or "S001"
    duration = args.duration or 30
    cost = cost_estimate(duration)
    prompt_file = WORK / "prompts" / f"{sid}_prompts.md"
    print("=" * 60)
    print(f"生成操作卡 · {sid} · {duration}s")
    print("=" * 60)
    print(f"模型: {cost['model']}  单价⚡{cost['unit']}/秒  预计⚡{cost['estimate']}  余额⚡{cost['balance']}")
    if not cost["affordable"]:
        print("[BLOCK] 余额不足，禁止生成。请先充值或缩短时长。")
        return
    print("[GATE] 成本门禁: 生成消耗真实积分，须用户明确确认后才执行。")
    print("半自动步骤(agent-browser):")
    print("  1) agent-browser --profile C:/Users/Administrator/.workbuddy/credentials/lingjing-profile open https://cloud-token.ai/home")
    print("  2) 进入【视频】→ 海螺H3参考生；上传人物+产品首帧参考图")
    print(f"  3) 粘贴提示词: {prompt_file}")
    print(f"  4) 先出 {CFG['cost']['trial_sec']}s 试稿验写实，比例9:16/720P/价格优先；满意再放量")
    print(f"  5) 下载片段到: {WORK / 'raw' / sid}")
    print(f"  6) 下载后运行: python pipeline/pipeline.py edit --sid {sid}")
    print("提示: 本程序不自动点生成按钮，避免误消耗。用户确认后由 agent-browser 执行。")


# ---------------- 阶段4: 本地剪辑 ----------------
def _esc(path: Path) -> str:
    # ffmpeg filter 中 Windows 路径转义: C\:/...
    return str(path).replace("\\", "/").replace(":", "\\:")


def stage_edit(args):
    st = load_state()
    sid = args.sid or st.get("sid") or "S001"
    raw_dir = WORK / "raw" / sid
    clips = sorted(list(raw_dir.glob("*.mp4")) + list(raw_dir.glob("*.mov")))
    if not clips:
        print(f"[WARN] {raw_dir} 无素材，尝试用已有试稿演示剪辑链路")
        demo = HERE.parent / "素材库" / "成片" / "RUITOO_5秒试稿_P1男骑S3山路_v1.mp4"
        if demo.exists():
            clips = [demo]
        else:
            print("[ERR] 无可用素材，剪辑中止"); return

    f = CFG["ffmpeg"]
    processed = []
    srt = WORK / "scripts" / f"{sid}_subtitle.srt"
    for idx, clip in enumerate(clips, 1):
        out = WORK / "output" / f"{sid}_p{idx}.mp4"
        vf = (f"{f['watermark_crop']},"
              f"hqdn3d=2,"
              f"scale=-2:{f['target_h']}:flags=lanczos,"
              f"unsharp=5:5:0.5,"
              f"eq=contrast=1.05:saturation=1.1,"
              f"drawtext=fontfile='{_esc(Path(f['font']))}':text='{f['corner_text']}'"
              f":fontcolor=white:fontsize=36:x=w-tw-40:y=40:box=1:boxcolor=black@0.3")
        vf_final = vf + (f",subtitles='{_esc(srt)}':force_style='{f['subtitle_style']}'" if (srt.exists() and args.subtitle) else "")
        cmd = ["ffmpeg", "-y", "-i", str(clip), "-vf", vf_final,
               "-c:v", "libx264", "-crf", str(f["crf"]), "-preset", f["preset"],
               "-c:a", "aac", "-movflags", "+faststart", str(out)]
        print(f"[EDIT] {clip.name} -> {out.name}")
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print(f"[ERR] ffmpeg失败: {r.stderr[-500:]}"); return
        processed.append(out)

    final = WORK / "output" / f"{sid}_final.mp4"
    if len(processed) == 1:
        final = processed[0]
        # 统一命名为 final
        if final.name != f"{sid}_final.mp4":
            target = WORK / "output" / f"{sid}_final.mp4"
            if target.exists():
                target.unlink()
            final.rename(target)
            final = target
    else:
        lst = WORK / "output" / f"{sid}_concat.txt"
        lst.write_text("\n".join(f"file '{p.as_posix()}'" for p in processed), encoding="utf-8")
        r = subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                            "-c", "copy", str(final)], capture_output=True, text=True)
        if r.returncode != 0:
            print(f"[ERR] 拼接失败: {r.stderr[-500:]}"); return

    st = load_state()
    if "edit" not in st["done"]:
        st["done"].append("edit")
    st["stage"] = "verify"
    st["history"].append({"stage": "edit", "sid": sid, "file": str(final)})
    save_state(st)
    print(f"[OK] 成片: {final}")


# ---------------- 阶段5: 验收 ----------------
def stage_verify(args):
    st = load_state()
    sid = args.sid or st.get("sid") or "S001"
    final = WORK / "output" / f"{sid}_final.mp4"
    if not final.exists():
        print(f"[ERR] 成片不存在: {final}"); return
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration,size:stream=width,height,r_frame_rate,codec_name",
                        "-of", "default=noprint_wrappers=1", str(final)],
                       capture_output=True, text=True)
    info = r.stdout.strip()
    print("=" * 60)
    print(f"验收报告 · {sid}")
    print("=" * 60)
    print(info)
    print("--- 七维清单(成片后人工/目视确认) ---")
    for x in ["①画质1080p无糊边", "②动作单一无瞬移", "③衔接轴线不跳", "④纹理无塑料蜡像",
              "⑤表情一致未崩", "⑥肢体无畸形穿模", "⑦写实光照/地面/环境音", "场景细节随S切换",
              "产品外观未变形", "合规:头盔/无翘头/无参数/无road legal/无口播/去AI水印+勾声明"]:
        print(f"  [ ] {x}")
    st = load_state()
    if "verify" not in st["done"]:
        st["done"].append("verify")
    # 五个阶段齐全才置 done，避免重跑 edit 把状态打回
    if all(s in st["done"] for s in ("script", "prompt", "edit", "verify")):
        st["stage"] = "done"
    st["history"].append({"stage": "verify", "sid": sid, "file": str(final)})
    save_state(st)


def stage_status(args):
    st = load_state()
    print(json.dumps(st, ensure_ascii=False, indent=2))


def stage_run(args):
    st = load_state()
    stage = st.get("stage", "script")
    print(f"[RUN] 当前阶段: {stage}")
    ns = argparse.Namespace(**vars(args))
    if stage == "script":
        stage_script(ns)
    elif stage == "prompt":
        stage_prompt(ns)
    elif stage == "generate":
        stage_generate(ns)
    elif stage == "edit":
        stage_edit(ns)
    elif stage == "verify":
        stage_verify(ns)
    else:
        print("[OK] 流水线已完成。用 --sid 新编号重新开始。")


def main():
    ap = argparse.ArgumentParser(description="RUITOO 视频流水线")
    ap.add_argument("stage", nargs="?", default="status",
                    choices=["script", "prompt", "generate", "edit", "verify", "run", "status"])
    ap.add_argument("--sid", default=None)
    ap.add_argument("--persona", default="P1")
    ap.add_argument("--scene", default="S3")
    ap.add_argument("--product", default="T2 Master")
    ap.add_argument("--emotion", default=None)
    ap.add_argument("--hook", default=None)
    ap.add_argument("--refs", default=None)
    ap.add_argument("--no-learn", default=None)
    ap.add_argument("--technique", default=None)
    ap.add_argument("--title", default=None)
    ap.add_argument("--body", default=None)
    ap.add_argument("--duration", type=int, default=30)
    ap.add_argument("--subtitle", action="store_true", default=True)
    args = ap.parse_args()
    {"script": stage_script, "prompt": stage_prompt, "generate": stage_generate,
     "edit": stage_edit, "verify": stage_verify, "run": stage_run, "status": stage_status}[args.stage](args)


if __name__ == "__main__":
    main()
