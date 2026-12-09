# 内核升级选型：只升内核，不带 Copilot / Chat / Sessions / AgentHost

> 给决策用的方案比较页。先看第 0、4、6 节，选一个组合，再执行第 7 节。
> 详细的技术数据与工具见 [UPGRADE_VSCODE_KERNEL.md](./UPGRADE_VSCODE_KERNEL.md)。
>
> - 基线 **VS Code 1.99.0** → 目标 **1.149.1**（当前 stable）
> - 本文数字来自本仓库实测 + 上游 1.149 文件树/入口文件实测，标注"待测/待确认"的除外

---

## 0. 一句话结论

| 你的原话 | 能不能做到 | 怎么做 |
| --- | --- | --- |
| 升内核 | 能 | 取 1.149.1 全量源码树（必须，见 2.1） |
| 不带 Copilot | **能，且最容易** | `extensions/copilot` 本就不在 `builtInExtensions` 里；档位 2 可物理删除（3,301 文件） |
| 不带 Chat | **能**，但分两层 | UI 层（`contrib/chat/browser`）可删；`contrib/chat/common` 是 `vscode.chat`/`vscode.lm` **扩展 API 契约**，删了 marketplace 里用 chat API 的扩展会坏 |
| 不带 Sessions / AgentHost | **能** | 1.149 里共 5,110 文件（`src/vs/sessions` 926 + `contrib/sessions` 647 + `platform/agentHost` 3,517 + `services/agentHost` 20），删掉 + 改注册 |

**推荐：档位 2（物理删除 UI 层、保留 API 契约）+ 步长 S1（直升 1.149.1）**，工期约 7 周；
若只想尽快拿到新内核、不介意代码还在树里，选 **档位 1 + S1**，工期约 6 周。

---

## 1. 要"不带"的东西到底有多大（1.149 树实测）

| 子系统 | 文件数 | 性质 | 能否物理删除 |
| --- | --- | --- | --- |
| `extensions/copilot/` | 3,301 | 普通内置扩展 | ✅ 完全可删（不打包 + 删目录） |
| `src/vs/workbench/contrib/chat/` | 1,990 | 工作台 chat | ⚠️ 拆两层 |
| ├ `contrib/chat/browser/` | 1,071 | chat UI（视图、输入、参与者） | ✅ 可删 |
| ├ `contrib/chat/electron-browser/` | 36 | 桌面端 chat 桥 | ✅ 可删 |
| └ `contrib/chat/common/` | 198 | 服务 + **扩展 API 类型来源** | ❌ 不能删（见 2.2） |
| `src/vs/workbench/contrib/sessions/` | 647 | Agents 会话视图 | ✅ 可删 |
| `src/vs/sessions/` | 926 | 新的 sessions 应用外壳 | ✅ 可删（需验证入口引用） |
| `src/vs/platform/agentHost/` | 3,517 | agent 宿主（含 codex 协议） | ✅ 可删 |
| `src/vs/workbench/services/agentHost/` | 20 | 宿主服务接线 | ✅ 可删 |
| `src/vs/workbench/services/chat/` | 2 | chat 权益服务 | ✅ 可删 |
| **合计** | **≈ 9,520 可删 + 198 保留** | | |

---

## 2. 两个决定方案走向的技术事实

### 2.1 必须取全量源码树，但"注册"是可以摘干净的
1.149.1 的 `workbench.common.main.ts` 里，agent 相关的导入/注册是**可枚举的 ~20 行**：

```
143: import './services/chat/common/chatEntitlementService.js';
144: import './services/agentHost/common/agentHostResourceService.js';
145: import '../platform/agentHost/browser/agentHostConnectionsService.js';
146: import '../platform/agentHost/browser/remoteAgentHostLocationPreferenceService.js';
178: import { AgentHostMcpOAuthMetadataService, ... } from '../platform/agentHost/common/agentHostMcpOAuthMetadataService.js';
232-236: contrib/chat/browser/{chat.shared,chat,agentHost,remoteAgentHost,chat.view}.contribution
243:    contrib/chat/browser/chatSessions/chatSessions.contribution
244-255: contrib/sessions/browser/{editorWindow, sessionInputBanners, chatView, agentsView...}.contribution
422-424: contrib/chat/browser/onboarding/{modelPickerTryout, chatInputSpotlightTour, agentPickerSpotlight}.contribution
```

**这就是"不带"的唯一硬改动点**：把这 20 行拿掉，那些子系统在运行时根本不会被加载。

### 2.2 但 `chat/common` 不能删：它是扩展 API 契约
1.99 本地树实测：**chat 目录之外，只有 13 个文件 import chat**，其中 **12 个都在 `src/vs/workbench/api/`**：

```
mainThreadChatAgents2 / mainThreadChatCodeMapper / mainThreadLanguageModels /
mainThreadLanguageModelTools / mainThreadChatStatus / mainThreadEditorTabs /
extHostChatAgents2 / extHostLanguageModels / extHostLanguageModelTools /
extHostCodeMapper / extHost.protocol / extHostTypeConverters
```

它们撑起 `vscode.chat`、`vscode.lm`、`vscode.lm.tools` 这些**公开扩展 API**。
删掉 `chat/common` = 摘掉这些 API = marketplace 里声明了 chat 能力的扩展在 Aster 里激活失败。
所以：**删 UI，留契约**。这也让 `vscode.d.ts` 不用改一行。

---

## 3. 现状诊断：为什么你们现在"去 Copilot"这么贵

现在的做法是 **Void 血统的"散落式注释"**：

| 文件 | 现状 |
| --- | --- |
| `contrib/chat/browser/chatParticipant.contribution.ts` | 388 行改动，成片的 `// import ...`、整块注释掉视图注册 |
| `contrib/chat/browser/actions/chatActions.ts` | 用 `/* ... */` 注释掉 Copilot 菜单项 |
| `contrib/chat/browser/chatInputPart.ts` | 74 行改动 |
| `contrib/chat/common/chatSessionStore.ts` | 会话存储改造 |

代价有两重：
1. **每次升级都要在上游改过的同一处重新解冲突**（这 4 个文件贡献了 8 个冲突块，其中 `chatParticipant.contribution` 是最脏的之一）；
2. 更糟的是**这 4 个文件里有 3 个在 1.149 已被上游改名/重构**（`chatWidget`→`widget/`、`chatInputPart`→`widget/input/`、`chatSessionStore` 位置变动），意味着这部分**注定要重做一遍**。

**结论：本次升级顺手把"去 Copilot"从"散落在业务文件里"改成"入口清单 + 删除脚本"。** 这件事本身就是把长期成本从 O(每次升级 × 十几处) 降到 O(1)。而且它只影响"要不要跑这些代码"，不影响 Orbit 自己的功能。

---

## 4. 三个裁剪档位（互斥，选一个）

### 档位 1 · 不打包 + 不注册（用户完全看不到）

| 项 | 内容 |
| --- | --- |
| 改动 | ① `product.json`：`builtInExtensions` 保持空（现状已是 0），确保不打包 copilot；② 3 个入口文件删 agent 相关 import：`workbench.common.main.ts`（~20 行）、`workbench.desktop.main.ts`、`workbench.web.main.ts`；③ **丢弃现有 4 个 chat 补丁**（不再改上游 chat 文件）；④ 兜底：若目标版本有"AI 功能总开关"类设置，默认关（**待确认**，本机 1.99 树中没有该设置键，当前网络无法向 1.149.1 核实） |
| 改动量 | 3 个文件 ~20–30 行 + `product.json` |
| 工期 | **1–2 天** |
| 效果 | 运行时完全不加载、UI 无任何入口；Orbit chat / Agents window 不受影响（走 `contrib/orbit`） |
| 体积 | 源码与编译产物仍在包内（不减） |
| 每次后续升级维护 | 解 3 个入口文件的几行冲突，**约半天/次**；且比现在少解 4 个 chat 文件的冲突 |
| 风险 | 低。缺点是"代码还在"，若有人用 devtools 或反查源码能看到 |

### 档位 2 · 物理删除 UI 层 + 保留 API 契约 ★ 符合"不想带上"

| 项 | 内容 |
| --- | --- |
| 删除 | `extensions/copilot/`、`contrib/chat/browser/`、`contrib/chat/electron-browser/`、`contrib/sessions/`、`src/vs/sessions/`、`platform/agentHost/`、`workbench/services/agentHost/`、`workbench/services/chat/`（合计 ≈9,520 文件） |
| 保留 | `contrib/chat/common/`（198 文件，API 契约），`vscode.d.ts` 不动 |
| 改写 | ① 3 个入口文件删 import（同档位 1）；② `workbench/api` 里 12 个 `mainThread*`/`extHost*` chat 注册改为不注册；③ `contrib/notebook` 的 chat contribution 摘掉 |
| 工具化 | 新增 `scripts/vendor/strip-agent.mjs`：**删除清单 + 锚点断言**（上游结构一变就报错，不静默失效），每次升级后跑一次 |
| 工期 | 档位 1 + **额外 4–6 天**（首次）；之后 **0.5–1 天/次** |
| 效果 | 树里、`out/` 里、安装包里都没有这些代码 |
| 体积 | 首包体积下降（**待实测**，按 `contrib/chat/browser` + `agentHost` + `sessions` 源码量估计 5–15 MB 量级，仅作预期不作承诺） |
| 风险 | 中。① 上游会继续往这些目录加东西（删除清单要跟着更新，脚本会报错提醒）；② `src/vs/sessions` 可能被 `workbench.ts`/启动流程引用，需编译纠错；③ 必须守住"`chat/common` 不删"这条线 |

### 档位 3 · 连 `vscode.chat` / `vscode.lm` API 一起摘（不建议）

摘掉 API 层 → `vscode.d.ts` 改、`workbench/api` 12 个文件重构、大量 marketplace 扩展报 "API 不存在"。
工期 7–10 周、生态破坏不可接受。**除特殊合规要求，不要选。**

---

## 5. 三种升级步长（和档位正交，任选其一搭配）

| 步长 | 内容 | 特点 |
| --- | --- | --- |
| **S1 直升 1.149.1** | 1.99.0 → 1.149.1 一次到位，按子系统分批合 | 推荐。已实测冲突总量 274 块，是可管理量级 |
| **S2 分站** | 1.99 → 1.11x → 1.13x → 1.149 | 每站出包回归，工期 ×1.8~2；适合需要"几个月内一直有可发版" |
| **S3 先到兼容档** | 先升到"最后一个尚未引入 agentHost/sessions 的版本"，再择机升到 1.149.1 | 天然不带 agentHost/sessions，但**哪个版本开始引入尚未探测出来**（见下） |

> S3 的前置探测：对 1.105/1.110/1.115/…/1.149 逐个检查 `src/vs/platform/agentHost`、`src/vs/sessions`、`contrib/sessions`、`extensions/copilot` 是否存在。
> 本次尝试时 GitHub raw 全部超时（本机网络问题），**该探测未完成**。可用 `scripts/upgrade-vscode/sync-upstream.mjs` 的树缓存机制在 P0 一次跑完。

---

## 6. 四个可选组合（请选一个）

| 组合 | 裁剪档 | 步长 | 工期 | 用户视角 | 后续升级成本 | 适合 |
| --- | --- | --- | --- | --- | --- | --- |
| **A 最快见效** | 档位 1 | S1 | **≈6 周** | 完全看不到 agent | 低（半天/次） | 只要求"用户界面里没有"，接受代码在树里 |
| **B 彻底不带（推荐）** | 档位 2 | S1 | **≈7 周** | 看不到 + 包内无代码 | 低（0.5–1 天/次，脚本化） | 你要的"不想带上"，且体积也降 |
| **C 最稳分站** | 档位 2 | S2 | **≈11–14 周** | 同上 | 同上 ×3 站 | 团队多人、需要持续发版 |
| **D 低风险先走一步** | 档位 1 | S3 + 后续 | **≈3–4 周**（第一站） | 看不到 agent | 中（要再升一次） | 想先拿到"离现在近很多"的内核，把 Electron43/pnpm/TS6 大坑推后 |

---

## 7. 推荐组合（B = 档位 2 + S1）的执行路线

| 阶段 | 动作 | 产出 / 验收 | 估时 |
| --- | --- | --- | --- |
| **P0** 基线 | 恢复 `sync-upstream.mjs`；打 `baseline/vscode-1.99.0`；生成 179 项补丁清单；新增 `check-patches` 指纹校验；跑冒烟基线 | `check-patches` 179/179 通过 | 1–2 天 |
| **P1** 收敛"去 agent" | 写 `scripts/vendor/strip-agent.mjs`（删除清单 + 锚点断言）；**先在 1.99 树上跑通**：删除清单为空（1.99 无 sessions/agentHost），只做"丢弃 4 个 chat 补丁 + 入口不 import" | 1.99 上功能与现在**逐项等价**，补丁面从 179 降到 ~175，且 chat 冲突块清零 | 2–3 天 |
| **P2** 工具链 | P2a：Node 24 + TS6 + xterm 6.1（低风险）；P2b：Electron 43 + pnpm + `build/*.js→*.ts`（高风险） | 编译/出包/安装全绿 | 3–5 天 |
| **P3** 合并主体 | 取 1.149.1 全树，按 8 个子系统分批重放补丁（构建资源 → base/platform → editor → 工作台外壳 → 终端 → api → 消失文件重落点） | 编译通过 + 每批 `check-patches` + 冒烟子项 | 8–12 天 |
| **P4** 执行裁剪 | 按 `strip-agent.mjs` 删 8 个目录、改 12 个 api 注册、改 3 个入口；编译纠错 | `grep -r "contrib/chat/browser" src/vs` 为空；启动无红屏 | 2–3 天 |
| **P5** 验证与发布 | 冒烟全绿；预览通道（独立 dataFolder/bundleId/更新清单）灰度 1–2 周；正式通道仍 1.0.x | 可回滚 | 3–5 天 + 灰度 |

**总计 ≈ 7 周**（P4 已含在档位 2 的增量里）。

### 验收"不带"的可执行判据
1. 命令面板搜 `chat` / `copilot` / `agent`：无上游条目（只有 Orbit 自己的）
2. 侧边栏/workbench 无上游 chat 容器、无 sessions 视图
3. `src/vs` 内 `grep -r "contrib/chat/browser" ` 为空，`grep -r "platform/agentHost"` 仅剩 `chat/common` 内允许的引用
4. 安装包内不含 `contrib/chat/browser`、`src/vs/sessions`、`platform/agentHost`、`extensions/copilot`
5. `vscode.chat`/`vscode.lm` API 仍可用（装一个用 LM API 的扩展验证）——**这是"留契约"的价值**
6. Orbit 功能全绿：发消息、工具调用、Agents window、历史会话、编辑应用

---

## 8. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| `src/vs/sessions` 被启动流程引用 | 删了启动失败 | P4 用编译错误驱动（`compile-client` 逐个消），脚本先删再修 |
| 上游继续扩 chat/sessions/agentHost | 每次升级要更新删除清单 | `strip-agent.mjs` 用**锚点断言**：结构不符直接报错，不静默失效 |
| 误删 `chat/common` | `vscode.chat`/`vscode.lm` API 消失 | 删除清单**白名单式**（只列可删目录），`chat/common` 永不在清单内 |
| Electron 43 / pnpm / TS6 | 出不了包 | P2 独立分支，保 Electron 34 + npm 出包路径 |
| xterm 6 | 终端 20 个补丁文件全废 | P2a 单独一轮终端专项 |
| 静默丢失（编译过但定制没了） | 品牌/布局失效 | `check-patches` 指纹校验阻断合入 |
| 裁剪后某些扩展行为异常 | 用户投诉 | 预览通道灰度 + 保留"档位 1"回退开关（入口清单可 revert） |

---

## 9. 决策表（勾一个我就开工）

| 选项 | 组合 | 工期 | 一句话 |
| --- | --- | --- | --- |
| **A** | 档位 1 + S1 | ≈6 周 | 最快升内核，用户完全看不到 agent，代码仍在树里 |
| **B** | 档位 2 + S1 | ≈7 周 | 彻底不带（你要的），加删除脚本，体积降，后续升级成本低 |
| **C** | 档位 2 + S2 | ≈11–14 周 | 最稳，分三站发版，适合不能长时间停在旧内核 |
| **D** | 档位 1 + S3 | ≈3–4 周（第一站） | 先到"还没引入 agentHost/sessions 的版本"，最大坑（Electron43/pnpm/TS6）推后 |
| **E** | 档位 3 | ≈7–10 周 | 连 API 一起摘，破坏扩展生态，不建议 |

---

## 10. 数据来源与未决项

| 数据 | 来源 |
| --- | --- |
| 基线 1.99.0、目标 1.149.1 | 上游 `package.json`/`.nvmrc` 逐字段实测；`update.code.visualstudio.com` |
| 各子系统文件数（1.149） | 上游 1.149.0 文件树（`tree-1.149.0.json`，由 `sync-upstream.mjs` 产出） |
| `workbench.common.main.ts` 的 20 行 agent 注册 | 1.149.1 该文件实测（第 143–255、422–424 行） |
| "chat 外仅 13 个文件引用" | 本仓库 1.99 树 `grep` 实测 |
| 179 补丁 / 274 冲突块 / 31 消失文件 | `.git/orbit-upgrade/report.json` |

**未决项（P0 补齐）**
1. 哪个版本开始引入 `src/vs/platform/agentHost` / `src/vs/sessions`（S3 的前提；本次因网络超时未完成）
2. 1.149.1 是否有"AI 功能总开关"类设置键（1.99 无；本次未能核实）
3. 裁剪后的实际包体积收益（P4 实测）
4. 1.149.1 中 `chat/common` 之外的跨目录引用数（本次只测了 1.99；用 `sync-upstream.mjs` 在 P0 复测）