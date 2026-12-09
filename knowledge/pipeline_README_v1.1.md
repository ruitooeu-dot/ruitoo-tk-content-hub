# RUITOO 视频流水线 v1.1（一条命令串起全流程）

> **v1.1 更新（2026-12-09）**：场景写实锚点从 4 字段升级为**11 维解剖**（时空/光线/地面接触/参照物/人群/声场分层/空气介质/色调对比/运镜物理反馈/不完美细节/失真禁区）。写脚本与出提示词阶段全字段调用，新增 `anatomy_check` 门禁——任一维缺失打印 `[BLOCK] 场景写实缺维` 禁止生成。详见 `knowledge/场景写实解剖库_RUITOO.md`。

> 核心：`pipeline.py` 把「GitHub 写脚本 → 出灵境AI提示词 → 生成 → 本地剪辑 → 验收交付」固化成一条可执行流水线。
> 唯一配置源：`config.json`（人物/场景/产品/写实映射/合规词/成本）。改配置即全流水线生效。
> 合规与成本门禁已写进程序：命中功率/速度/road legal 禁词直接 BLOCK；余额不足禁止生成。

## 一、五阶段

| 阶段 | 命令 | 产出 | 积分 |
|---|---|---|---|
| ① script | `python pipeline/pipeline.py script --sid S002 --persona P6 --scene S7 --product M5 Pro --duration 30` | 6段脚本.md + 字幕.srt + 合规/成本自检 | 0 |
| ② prompt | `python pipeline/pipeline.py prompt --sid S002 --persona P6 --scene S7 --product M5 Pro` | 可粘贴的分段提示词包（含写实七维尾段） | 0 |
| ③ generate | `python pipeline/pipeline.py generate --sid S002` | 生成操作卡（模型/参考图/成本/下载路径） | 需你确认 |
| ④ edit | `python pipeline/pipeline.py edit --sid S002` | ffmpeg 去水印→降噪→缩放→锐化→调色→烧字幕→角标→拼接 | 0 |
| ⑤ verify | `python pipeline/pipeline.py verify --sid S002` | ffprobe 参数 + 七维验收清单 | 0 |

**一键跑**：`python pipeline/pipeline.py run --sid S002 ...` —— 每次只推进到下一个待办阶段，避免误触生成。

## 二、生成阶段为什么是"半自动"

灵境AI是网页端（cloud-token.ai），登录/选模型/传参考图/点生成是浏览器交互，无法用纯脚本可靠驱动，误点会真实扣积分。所以：
- 程序只**打印操作卡**，把提示词、模型、参考图、成本、下载路径全部准备好；
- 由 WorkBuddy 用 `agent-browser` 在**你确认成本后**执行生成，片段下载回 `work/raw/<sid>/`；
- 下载后 `edit` 阶段自动接手。这样既省积分又可回滚。

## 三、人物×场景×产品匹配（写脚本时程序自动换轴校验）

- P1男骑→S3/S8 · P2女通勤→S2/S7 · P3校园→S6 · P4亲子→S5 · P5潮人→S4/S7 · P6夜骑→S7/S8
- 产品：T2 Master→S3/S4（特技，封闭场地）· M5 Pro→S2/S1（通勤背景）· RT6→S5（家庭）
- ⚠️ `首帧_实车_去白底.jpg` 是 M5 Pro，别当 T2 Master 用。

## 四、合规红线（程序硬门禁）

戴头盔 · 公共道路不翘头 · 不喊功率速度数值 · 不写 road legal · 无口播 · 去AI水印+勾声明 · 引流期产品只做背景。
脚本命中禁词 → 打印 `[BLOCK]`，禁止进入生成。

## 五、目录结构

```
pipeline/
├── config.json            唯一配置源
├── pipeline.py            主控程序（5阶段 + run状态机）
├── README.md              本说明
└── work/
    ├── state.json         状态机（记录跑到哪一步）
    ├── scripts/           <sid>_script.md + <sid>_subtitle.srt
    ├── prompts/           <sid>_prompts.md
    ├── raw/<sid>/         灵境AI下载的原始片段（放这里）
    └── output/            <sid>_final.mp4 成片
```

## 六、成本现状（2026-12-09）

余额⚡0.29；海螺H3参考生⚡0.0467/秒 → 5秒试稿≈⚡0.23，仅够1条。程序默认只出脚本和提示词，**不擅自生成**，生成前须用户确认。
