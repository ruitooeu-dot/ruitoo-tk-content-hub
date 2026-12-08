# GitHub 能力全解 × RUITOO 落地手册（2026-12-08 实地核查）

> 本轮只做调研与手册沉淀，**未改动仓库、未消耗任何额度**。
> 数据来源：GitHub 官方 API 实地核查 + 官方文档（2026-12-08 抓取）。

---

## 一、我们账号/仓库的真实状态（API 实查）

| 项 | 实测值 | 含义 |
|---|---|---|
| 账号 | `ruitooeu-dot`（User，2026-12-08 新建） | 新号，无历史 |
| 仓库 | `ruitooeu-dot/ruitoo-tk-content-hub` | **公开(public)**，非私有 |
| 仓库权限 | admin/maintain/push/triage/pull 全 True | 当前 token 拥有完整管理权 |
| token scope | 仅 `repo` | 能读写代码；**不含 workflow/admin scope** |
| 分支 | 仅 `main`，未保护 | 无 branch protection |
| Collaborators | 仅账号本人 | 无协作者 |
| Actions | 0 个 workflow、0 次 run | 未启用任何自动化 |
| Issues / Wiki / Projects | 全部启用 | 现成可用 |
| **Copilot 订阅** | **无**（billing/plan 接口全 404） | 只有 Copilot Free 权益 |

**关键结论**：账号没有付费 Copilot。所以"让 GitHub 自己上网找爆款、自动拆视频、定时跑"这类**云端自治能力目前用不了**——这是账号订阅问题，不是仓库配置问题。

---

## 二、GitHub Copilot 完整能力矩阵（官方文档核实）

### 2.1 八种自定义/扩展能力

| 能力 | 是什么 | 文件位置 | 触发方式 | 网页端(GitHub.com)支持? |
|---|---|---|---|---|
| 自定义指令 Instructions | 常驻上下文，自动生效 | `.github/copilot-instructions.md`（全库）<br>`.github/instructions/*.instructions.md`（按路径）<br>`AGENTS.md`（第三方Agent） | 自动 | ✓ 支持 |
| 提示文件 Prompt files | 可复用任务模板，带变量 | `.github/prompts/*.prompt.md` | 手动 `/` 引用 | **✗ 不支持**（仅 IDE） |
| 自定义代理 Custom agents | 有独立指令/工具的专家角色 | `.github/agents/NAME.md` | 手动下拉选择 | ✓ 支持 |
| Subagents | 主代理派生的隔离子代理 | 无文件（运行时） | 自动/引用 | ✗（CLI/IDE） |
| **代理技能 Agent Skills** | 按需加载的"指令+脚本+资源"文件夹 | `.github/skills/NAME/SKILL.md` | **自动按相关性触发** | ✓ 支持 |
| Hooks | 生命周期事件触发的确定性命令 | `.github/hooks/*.json` | 自动 | ✓ 支持 |
| MCP 服务器 | 连接外部工具/API/数据 | 仓库设置 / `mcp.json` | 自动或按名调用 | ✓（cloud agent） |
| Copilot 连接器 | 已验证服务的免配置连接 | UI 配置 | 自动 | ✓（云沙盒，非 Actions） |

### 2.2 指令优先级（GitHub.com，从高到低）
个人说明 > 仓库路径级(`.github/instructions/`) > 仓库级(`copilot-instructions.md`) > 代理说明(`AGENTS.md`) > 组织说明。
> 我们目前只有仓库级一份，已生效。

### 2.3 免费 vs 付费（决定能做什么）

| 能力 | Copilot Free（当前） | Pro $10/月 |
|---|---|---|
| Copilot Chat（网页/移动端） | ✓ 可用（自动选模型） | ✓ 可选模型 |
| 自定义指令仓库级 | ✓ | ✓ |
| 提示文件 | ✓（仅IDE，网页端✗） | ✓ |
| MCP | ✓（CLI/IDE） | ✓ |
| **Copilot in the cloud / cloud agent** | **✗** | ✓ |
| **代理模式 Agent mode** | **✗** | ✓ |
| **代理技能 Skills** | **✗**（官方文档：cloud agent 仅付费） | ✓ |
| **定时自动化 Automations** | **✗** | ✓ |
| 组织级指令 | ✗（需 Business/Enterprise） | ✗ |

**一句话**：免费版能"聊天+记规则"；要 GitHub **自己动手干活**（找爆款、拆视频、定时跑）必须 Pro。

---

## 三、MCP 详情（最值得关注的工具层）

- **cloud agent 默认自带两个 MCP**：
  - `github` — 仓库数据（issue/PR），默认只读当前库
  - `playwright` — 网页读取/交互/截图，但**默认只能访问 localhost**（这是找外部爆款的最大障碍）
- **配置位置因平台而异**（不要混用）：
  - 网页端 cloud agent/code review → 仓库 Settings 里配 MCP
  - Copilot CLI → 项目 `mcp.json`（GitHub MCP 内置免配）
  - IDE → 各自配置
- **限制**：个人+仓库级最多 50 个 MCP；cloud agent 自主调用工具**不额外请求批准**（要谨慎授权）；只支持工具，不支持 MCP 的 resources/prompts。
- **安全**：优先 OAuth；最小权限；公开库受 push protection 保护。

---

## 四、针对 RUITOO 工作的落地判断

### 4.1 现在（免费版）就能做的
| 动作 | 价值 | 状态 |
|---|---|---|
| 仓库级指令教规则 | 已把全部 RUITOO 规则+爆款SOP+去重台账写入 | ✅ 已做 |
| Copilot Chat 问答出脚本 | 在网页端问它"按台账对标出脚本"，它读指令回答 | ✅ 立即可用 |
| Issues 建爆款猎取队列 | 免费，手动记录待拆案例 | ✅ 立即可用 |
| 提示文件（仅当你用 VS Code/IDE） | 把"拆爆款"做成 `/` 命令 | ⚠️ 需 IDE，网页端无效 |

### 4.2 付费(Pro $10/月)才能真正自动化的
| 动作 | 依赖能力 |
|---|---|
| GitHub **自己上网搜**新爆款 | cloud agent + MCP（需配联网搜索/浏览器 MCP） |
| 定时每周自动找爆款、更新台账 | Automations |
| 把"爆款拆解"做成按需自动加载的技能包 | Agent Skills |
| 专属"爆款拆解 Agent" | 自定义代理 |

### 4.3 关键现实
你之前要求的"让 GitHub 后续自己去找爆火视频、拆开分析、生成自有脚本、且不重复"——**这套流程的规则已经写进仓库了**（copilot-instructions + 爆款猎取拆解SOP + 去重台账），但**自动执行缺一个付费 Copilot 订阅**。没有订阅时，它只能在你在场时用 Chat 响应；有订阅后，才能自己定时跑、自己上网搜。

---

## 五、可选升级路径（按成本排序）

| 方案 | 成本 | 能达到 |
|---|---|---|
| A. 现状（免费） | ¥0 | 你在时问它出脚本/拆案例，读全部规则 |
| B. 开 Copilot Pro | $10/月 | 真正自动：定时找爆款+拆视频+写台账 |
| C. Pro + 联网MCP | $10/月+ | GitHub 能上网搜真实爆款（突破 playwright 仅 localhost 限制） |
| D. 继续用 WorkBuddy/灵境AI 做执行层 | 现有 | GitHub 只当"知识+规则中枢"（当前实际分工） |

**推荐**：内容执行仍由 WorkBuddy + 灵境AI 承担（已跑通），GitHub 作为规则/台账中枢。若要 GitHub 全自动猎取爆款，再开 Pro。

---

## 六、核查方法备忘（供下次复用）
- 账号/仓库：`GET /user`、`GET /repos/{owner}/{repo}`
- Copilot订阅：`GET /user/copilot/billing`（404 = 无订阅）
- token scope：响应头 `X-OAuth-Scopes`
- 工作流：`GET /repos/{owner}/{repo}/actions/workflows`
- 能力边界以官方文档 `copilot/get-started/plans` 与 `customization-cheat-sheet` 为准（2026-12-08 版）。
