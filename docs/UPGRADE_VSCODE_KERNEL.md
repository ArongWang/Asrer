# Aster VS Code 内核升级方案（1.99.0 → 1.149.1）

> 目标：把编辑器内核升到当前最新稳定版，**升级前后现有功能行为不变**。
> 本文所有数字均为本仓库实测，命令见第 11 节，可复跑。
>
> - 编写日期：2026-12-09
> - 代码基线：**VS Code 1.99.0**（2025-03）
> - 升级目标：**VS Code 1.149.1**（当前 stable，实测 `update.code.visualstudio.com` 返回 `1.149.1`）
> - 参考：`backup/vscode-1.149-upgrade` 分支上 2026-12-08 的分析草稿与 `scripts/upgrade-vscode/sync-upstream.mjs`（本方案在其数据基础上重新核实并改写策略）
> - **要"不带 Copilot / Chat / Sessions / AgentHost"的选型对比 → [UPGRADE_KERNEL_NO_AGENT.md](./UPGRADE_KERNEL_NO_AGENT.md)**

---

## 1. 结论摘要

1. **基线不是 1.95.0，而是 1.99.0。** `product.json` 的 `"version": "1.95.0"` 是历史遗留，与实际代码不符（第 2.1 节有逐字段比对）。
2. **自定义部分是"纯新增 + 179 个核心补丁"**：`src/vs` 5,910 个文件里，753 个在 `contrib/orbit`（纯新增，不受升级影响），真正要跟着上游走的是 **179 个改过的上游文件**，真实改动约 **7,300 行** 代码/样式。
3. **不能"只升内核、跳过上游 agent 体系"**：1.149.1 的 `workbench.common.main.ts` 直接 import `contrib/chat`、`sessions`、`platform/agentHost`，且大量公用类型来自这些模块。正确做法是**取全量源码树 + 打包与注册层裁剪**（不随包发布 `extensions/copilot`，不注册上游 chat/sessions 的 UI 入口）。
4. **多数变更可以自动落地，少数必须人工**：138 个补丁文件参与三方合并 → 47 无冲突、91 有冲突（共 274 个冲突块）；另有 **31 个文件上游已删除或改名**，必须人工重新找挂点。
5. **最大隐性风险不是编译失败，而是"静默丢失"**：编译通过、启动正常，但水印、auxbar、contextview、快捷键定制默默失效。本方案用**补丁指纹校验**（第 5.2 节）把这类问题变成可自动拦截的。
6. **"不影响现有功能"靠三道工程手段保证**，不是靠一次做对：① 升级前先做补丁瘦身，且瘦身只在旧内核上验证；② 补丁指纹 + 冒烟门禁；③ 新内核走独立发布通道，老通道不动（第 5 节）。
7. **工作量**：单人 **23–37 个工作日（约 5–7.5 周）**，含 1–2 周灰度期（第 4 节阶段表）。

---

## 2. 现状实测

### 2.1 基线确认（1.99.0，非 1.95.0）

工具链指纹与本仓库逐字段相同 ↔ 上游 tag 的 `package.json` 实测：

| 依赖 | 本仓库 | 上游 1.99.0 | 上游 1.100.0 |
| --- | --- | --- | --- |
| `electron` | 34.3.2 | 34.3.2 ✅ | 34.5.1 |
| `@vscode/policy-watcher` | ^1.3.0 | ^1.3.0 ✅ | ^1.3.2 |
| `@xterm/xterm` | 5.6.0-beta.99 | ^5.6.0-beta.99 ✅ | ^5.6.0-beta.101 |
| `typescript` | 5.8.0-dev.20250207 | ^5.8.0-dev.20250207 ✅ | ^5.9.0-dev.20250416 |

结论：基线 = 1.99.0。`product.json` 的 `version` 字段应在升级完成时改为 `1.149.1`（否则扩展 `engines.vscode` 判定、更新渠道、崩溃上报版本都会错）。

### 2.2 本仓库相对 1.99.0 的改动画像

| 项 | 数量 |
| --- | --- |
| git 跟踪文件总数 | 8,775 |
| 与 1.99.0 完全一致 | 7,964（90.8%） |
| 改过的上游文件（核心补丁） | **179** |
| 新增文件 | 632（`contrib/orbit` 501、`platform/browserView` 10、open-remote-ssh/wsl 47、`extensions/theme-aster` 5、其它） |
| 删除的上游文件 | 34 |

补丁密度（按区域）：

| 区域 | 文件数 |
| --- | --- |
| `src/vs/workbench/browser` | 31 |
| `src/vs/workbench/contrib` | 31 |
| `build/` | 26 |
| `resources/` | 19 |
| `extensions/simple-browser` | 8 |
| `src/vs/workbench/services` | 7 |
| `src/vs/platform/terminal` | 5 |

补丁体量（169 个可 diff 文件，共 19,478 改动行；去掉 `package-lock.json` 8,668 行、图标 `code.xpm` 2,270 行与文档后 ≈ **7,263 行**）：

| 改动行数 | 文件 |
| --- | --- |
| 680 | `src/vs/workbench/contrib/terminal/browser/media/terminal.css` |
| 542 | `src/vs/workbench/browser/parts/editor/editorGroupWatermark.ts`（letterpress 水印） |
| 492 | `src/vs/workbench/browser/parts/sidebar/media/sidebarpart.css` |
| 455 | `src/vs/workbench/contrib/terminal/browser/terminalGroup.ts` |
| 388 | `src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts` |
| 319 | `src/vs/workbench/browser/layout.ts` |
| 310 | `src/vs/workbench/contrib/themes/browser/themes.contribution.ts` |
| 282 | `src/vs/workbench/browser/parts/compositeBarActions.ts` |
| 232 | `src/vs/workbench/browser/parts/titlebar/media/titlebarpart.css` |
| 207 | `src/vs/workbench/browser/parts/auxiliarybar/media/auxiliaryBarPart.css` |

> 注意：补丁是**实打实的功能改造**，不是字符串替换。例如 `layout.ts` 引入了新的 `chathistory` 布局区域与"OS 级活动窗口跟踪"（`_activeWindowId`），`parts/chathistory/` 是本仓库新增的工作台区（3 文件）。

### 2.3 上游 1.99.0 → 1.149.1 的变化规模

| 类型 | 文件数 |
| --- | --- |
| 修改 | 4,207 |
| 新增 | 14,766 |
| 删除 | 941 |
| 未变 | 3,029 |

新增集中在架构级重构，而非功能叠加：

| 新子系统 | 1.149.0 树文件数 |
| --- | --- |
| `src/vs/platform/agentHost/` | 3,517 |
| `extensions/copilot/` | 3,301 |
| `src/vs/workbench/contrib/chat/` | ≈1,990（1.99 时为 275） |
| `src/vs/sessions/` | 926 |

运行环境变化（上游 1.149.1 实测）：

| 项 | 当前（1.99.0） | 目标（1.149.1） |
| --- | --- | --- |
| Node（`.nvmrc`） | 20.18.2 | **24.22.3** |
| Electron | 34.3.2 | **43.8.13**（改由 `package.json` 的 `nativeBuild` 指定） |
| TypeScript | 5.8.0-dev | **`npm:@typescript/typescript6@^6.0.2`** |
| xterm | 5.6.0-beta.99 | **6.1.0-beta.337** |
| 包管理 | npm + `package-lock.json` | **pnpm 12.16.0 + `pnpm-lock.yaml`** |
| 构建脚本 | `build/gulpfile.vscode.js` | `build/gulpfile.vscode.ts`（`.js` 全量转 `.ts`） |
| `build/lib/policies.ts` | 存在（本仓库已改） | **已删除** |
| `policy-watcher` | ^1.3.0 | ^1.7.0 |

目录层改名（"文件消失"的真实原因）：

| 1.99.0 路径 | 1.149.1 位置 |
| --- | --- |
| `src/vs/platform/terminal/**`（5 个补丁文件） | 结构保留，但接口有变 |
| `src/vs/editor/browser/services/hoverService/hoverService.ts` | `src/vs/platform/hover/browser/hoverService.ts` |
| `src/vs/workbench/services/secrets/electron-sandbox/secretStorageService.ts` | `.../electron-browser/...` |
| `src/vs/workbench/electron-sandbox/parts/dialogs/dialogHandler.ts` | `src/vs/workbench/electron-browser/parts/dialogs/...` |
| `src/vs/workbench/electron-sandbox/actions/developerActions.ts` | `.../electron-browser/actions/...` |
| `src/vs/workbench/contrib/chat/browser/chatWidget.ts` | `contrib/chat/browser/widget/chatWidget.ts` |
| `src/vs/workbench/contrib/chat/browser/chatInputPart.ts` | `contrib/chat/browser/widget/input/chatInputPart.ts` |

即全局性的 `electron-sandbox` → `electron-browser` 层改名，以及 chat 的 `widget/` 子目录重构。

### 2.4 179 个补丁在新版本上的下场（三方合并预演实测）

| 情况 | 数量 | 处理方式 |
| --- | --- | --- |
| 上游 1.149 未动该文件 | 14 | 原样保留 |
| 上游改过，三方合并无冲突 | 47 | 自动合并 |
| 上游改过，有冲突 | 91（**274 个冲突块**） | 人工解冲突 |
| 上游已删除/改名该文件 | 31 | 人工重找挂点（10 个二进制按 ours 保留） |

冲突最重的前 10：

| 冲突块 | 文件 |
| --- | --- |
| 20 | `src/vs/workbench/browser/parts/editor/editorGroupWatermark.ts` |
| 17 | `src/vs/platform/terminal/test/node/terminalEnvironment.test.ts` |
| 14 | `package.json` |
| 10 | `src/vs/workbench/browser/layout.ts` |
| 9 | `src/vs/workbench/browser/parts/auxiliarybar/auxiliaryBarPart.ts` |
| 9 | `src/vs/workbench/services/auxiliaryWindow/browser/auxiliaryWindowService.ts` |
| 8 | `src/vs/workbench/browser/parts/editor/media/editorgroupview.css` |
| 8 | `src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts` |
| 7 | `src/vs/workbench/contrib/terminal/browser/terminalMenus.ts` |
| 6 | `extensions/simple-browser/src/extension.ts`、`terminalActions.ts`、`build/linux/rpm/dep-lists.ts` |

274 个冲突块是可管理量级 —— 说明**全量升级工程可行**；难点集中在 31 个"文件已消失"的挂点和构建链（pnpm / TS6 / Electron 43）迁移。

---

## 3. 三个必须先接受的硬约束

### 约束 A：不能"只搬内核的一部分"
1.149.1 的 `workbench.common.main.ts` 直接 import chat / sessions / agentHost 的 contribution，工作台外壳（`layout.ts`、`parts/*`、`workbench.ts`）大量类型也来自这些模块。缺文件根本编译不过。

**所以"跳过上游 agent 体系"只能在三个层面实现，不能在源码树层面实现：**

| 层 | 做法 |
| --- | --- |
| 代码层 | 完整采用 1.149.1 源码树（含 chat/sessions/agentHost 代码），保证编译一致 |
| 打包层 | `product.json` 的 `builtInExtensions` 不含 `extensions/copilot`（现状本来就是 0 个），不随包发布上游 Copilot |
| 注册/UI 层 | 不注册或隐藏上游 chat / sessions 的视图容器、命令、欢迎页入口，保留 Aster 自己的 chat 与 Agents window |

### 约束 B：成本全在 179 个补丁的"重落点"，且分布不均
- 有 28 个补丁文件位于布局/外壳关键路径（`layout`、`auxiliarybar`、`sidebar`、`activitybar`、`titlebar`、`compositeBar`、`watermark`、`panel`、`hover`、`contextview`、`actionWidget`、`keybinding`）。
- 终端相关补丁 **20 个文件**（不只是 CSS：`terminalGroup` 455 行、`terminalActions` 156 行、`terminalMenus` 85 行…），而 xterm 从 5.6 跨到 6.1，是本次接口变动最集中的一块。
- `contrib/orbit` 几乎是"纯新增"，只有 3 个文件触及上游内部接口（`hoverService`、`auxiliaryWindowService`、`sidebarPane`），这决定了 **Aster 本体不需要重写**。

### 约束 C：真正的风险是静默丢失，不是编译失败
典型场景：上游重写了 `editorGroupWatermark.ts`，你的 542 行 letterpress 定制没能合进去，但编译 100% 通过、应用也能启动 —— 用户第一次发现"水印/Aster 标识/auxbar 行为"没了，是在发版之后。

**因此方案里必须有"补丁指纹校验"这一环**（见 5.2），否则"不影响现有功能"无法证明。

---

## 4. 推荐方案：五阶段（每阶段独立可回退）

原则：**每个阶段结束时都能 `compile-client` 通过、能启动、能出包；任一段失败只回退该段。**

### P0 — 基线与护栏（1–2 天）

| 动作 | 说明 |
| --- | --- |
| 固化基线 | 从 tag 恢复 `scripts/upgrade-vscode/sync-upstream.mjs`；打 tag `baseline/vscode-1.99.0` 作为"升级前的纯净起点" |
| 补丁清单 | 生成 `patches/manifest.json`：179 项，每项记录 `path` / 所属子系统 / 改动行数 / 归属（品牌、布局、终端、交互、构建、文档）/ 是否可外置 |
| 指纹校验 | 新增 `scripts/upgrade-vscode/check-patches.mjs` + `npm run check-patches`：对每个补丁断言"锚点文本存在且上游默认文本已消失"，覆盖当前树 |
| 冒烟基线 | 把第 8 节清单落地为 `docs/SMOKE_CHECKLIST.md`，并按当前 1.0.0 版本跑一遍，记录基线结果（含截图） |
| 分支 | `feat/kernel-1.149` 从 `main` 切出；`main` 冻结为 1.0.x 维护线 |

验收：`npm run check-patches` 在 1.99.0 树上 **179/179 通过**（这条就是对"现有功能"的可执行定义）。

### P1 — 补丁瘦身（5–8 天，**只在 1.99.0 内核上做**）

目的：把能外置的补丁移出核心源码，缩小 P3 的合并面。这一步在旧内核上做，可以逐项对比验证，风险最低 —— 这是"不影响现有功能"的第一道保险。

| 迁移方向 | 候选 | 预期收益 |
| --- | --- | --- |
| → `product.json` / `resources/` / 构建脚本 | 品牌名、图标、安装器、版本号双轨（`productVersion` vs `applicationVersion`） | 保持最小必要的构建层改动 |
| → `extensions/theme-aster`（已存在）或主题贡献 | 水印/letterpress 配色、`dark_modern.json`、gettingStarted / walkthrough / releasenotes 的 CSS 覆盖 | 减少外壳 CSS 补丁 |
| → `configurationDefaults` 扩展贡献 | 默认设置项、部分键位（能不进 `keybindingsRegistry` / `editorOptions` 的就不进） | 减少平台层补丁 |
| → 独立内置扩展 | `extensions/simple-browser`（本就是扩展，8 个文件自成一体） | 只需跟扩展自身接口，不跟工作台走 |
| 必须保留核心补丁 | `layout.ts`、`parts/chathistory/`、`auxiliaryBar*`、`contextview`、`hover`、`actionList`、`terminal*`、`workbench.common.main.ts` 注册 | 承认是硬耦合 |

> 目标值（假设，需 P0 审计确认）：179 → **≤130 个文件**；其中 28 个关键路径文件必然保留。
> 若某项判定"无法外置"，保持原样并在清单里标记 —— 瘦身不是 KPI，**减少的是合并风险，不是文件数**。

验收：`check-patches` 通过 + 冒烟清单全绿 + 与 P0 基线逐项对比无差异；一个阶段一个 commit，可按子系统 revert。

### P2 — 工具链前移（3–5 天，独立分支）

把"环境问题"和"合并问题"分开。建议拆两步，各自可独立发版：

- **P2a（低风险，先做）**：Node 20 → 24.22.3、TypeScript → 6.x、xterm 5.6 → 6.1（终端 20 个补丁文件专项）、`policy-watcher` ^1.7.0。仍保留 npm + Electron 34 + `build/*.js`。
  - 风险点：`browser/react` 的 tsup 流水线是否吃 TS6；ESLint 9 配置；xterm 6 的 API 变化（`terminalGroup`、`terminalActions`、`xtermTerminal`）。
- **P2b（高风险，后做）**：Electron 34 → 43、npm → pnpm 12.16.0、`build/*.js` → `*.ts`。
  - 风险点：macOS 签名/公证与 `scripts/codesign-macos.sh`、`make-dmg.sh`、`publish-release.sh`、`scripts/update-latest-json.js`（Ed25519 签名清单）、Windows 安装器（`build/win32/code.iss`）、Linux 依赖清单（6 个 `dep-lists` 补丁文件）。
  - 保底策略：pnpm 迁移期保留 npm 脚本入口，出包脚本一套、包管理两套并行验证。

验收：`compile-client`、`buildreact`、`eslint`、`test-node`、`smoketest` 全绿；能出 dmg/exe/deb 并安装运行；`verify-update-manifest.js` 校验通过。

### P3 — 单跳合并到 1.149.1（8–12 天）

不做多站中转（1.11x → 1.13x），直接 1.99.0 → 1.149.1：理由是三站方案要把工具链迁移、目录改名、chat 重构各付一次回归成本，且中间站也要出包，工期×2 以上，而冲突总量已实测为 274 块。

按**子系统分批**落地，每批一个 commit 序列：

| 批次 | 内容 | 参考冲突量 |
| --- | --- | --- |
| ① 构建与资源 | `build/**`、`resources/**`、`package.json`、`pnpm-lock.yaml`、`eslint.config.js` | 26 + 19 文件，`package.json` 14 块 |
| ② `src/vs/base` + `src/vs/platform` | `contextview`、`hover`、`actionList`、`keybinding`、`terminal` 平台层 | 5+5+4+… |
| ③ `src/vs/editor` | `editorOptions`、`smartSelect`、`lineSelection`、hover 服务挂点 | 少量 |
| ④ 工作台外壳 | `layout.ts`、`parts/*`、`titlebar`、`sidebar`、`auxiliarybar`、`compositeBar`、`chathistory` | 31 文件，最重 |
| ⑤ 终端 | 20 个文件（含 680 行 CSS） | 6–17 块/文件 |
| ⑥ chat 挂点 + 注册 | `chatParticipant.contribution`、`workbench.common.main.ts`、`workbench.desktop.main.ts` | 8 块 + 目录重构 |
| ⑦ api / 扩展宿主 | `extHostConfiguration`、`extHostConsoleForwarder`、`microsoft-authentication` | 少量 |
| ⑧ 31 个消失文件重落点 | 见第 7 节对照表 | 纯人工 |

每批完成后立即：`compile-client` + `check-patches`（该批次覆盖的项）+ 对应冒烟子项。

验收：三平台构建成功；第 8 节冒烟全绿；Aster 收发消息、工具调用、Agents window、编辑应用全部正常。

### P4 — 上游 agent UI 裁剪与品牌收口（3–5 天）

- 不注册/隐藏：上游 chat 视图容器、sessions 入口、Copilot 相关命令与欢迎页引导；确认不出现登录/订阅提示。
- 保留：Aster chat（`contrib/orbit`）、Agents window（auxiliary window + `chathistory` 区）。
- `product.json`：`version` → `1.149.1`，`builtInExtensions` 确认为空（不打包 copilot）。
- 顺手修（可选，低成本）：`product.json` 里残留的 `"win32ShellNameShort": "O&rbit"`、`serverDataFolderName: ".aster-server"`、`tunnelApplicationName: "aster-tunnel"` 等改名遗漏。

验收：启动后无上游 chat/agent 入口；`contrib/orbit` 无红屏、无未捕获异常。

### P5 — 双通道发布与灰度（3–5 天 + 1–2 周观察）

这是"不影响现有功能"的**最后一道保险**：

| 项 | 做法 |
| --- | --- |
| 版本线 | 新内核版本号 `2.0.0`；`main` 上 1.0.x 继续基于 1.99.0 出补丁版本 |
| 隔离 | 预览版用独立 `dataFolderName`（如 `.aster-editor-preview`）与 `darwinBundleIdentifier`，可与正式版并存安装；更新清单走独立 key（`update/latest.json` 的 preview 段） |
| 灰度 | 先内部 + 少量用户群，观察 1–2 周崩溃率/关键路径；无问题后把默认更新通道指向 2.x |
| 回滚 | 清单签名与 `verify-update-manifest.js` 已就绪，回滚 = 把通道指回 1.0.x 清单；用户数据不跨目录，回退无损 |

验收：预览通道可安装、可自动更新、可回滚；正式通道不受影响。

### 工时汇总（单人）

| 阶段 | 估时 |
| --- | --- |
| P0 基线与护栏 | 1–2 天 |
| P1 补丁瘦身 | 5–8 天 |
| P2 工具链（a: 2–3 天 / b: 3–5 天） | 3–5 天（并行则 5 天） |
| P3 单跳合并 | 8–12 天 |
| P4 裁剪与品牌 | 3–5 天 |
| P5 发布与灰度 | 3–5 天 |
| **合计** | **23–37 个工作日（约 5–7.5 周）** |

---

## 5. 保证"不影响现有功能"的六道护栏

### 5.1 等价比对（P1 在旧内核上做）
补丁瘦身只改"补丁放在哪里"，不改行为。因为跑在 1.99.0 内核上，任何一项退缩都能立刻对比出来，且能单独 revert —— 把"升级"拆成"搬家"和"换内核"两件事。

### 5.2 补丁指纹校验（核心机制）
`patches/manifest.json` 每一项包含：

```jsonc
{
  "id": "watermark-letterpress",
  "path": "src/vs/workbench/browser/parts/editor/editorGroupWatermark.ts",
  "subsystem": "workbench-shell",
  "mustContain": ["letterpress", "Aster"],
  "mustNotContain": ["Get started with VS Code"],   // 上游默认文本必须已消失
  "rationale": "启动页水印品牌化"
}
```

`npm run check-patches` 在 CI 与本地跑：**任何一项 fail 就阻断合入**。这样"编译过但功能丢失"会变成红色构建，而不是用户投诉。
（P0 建清单时对 179 项逐一提取锚点，是这部分主要工作量。）

### 5.3 门禁流水线
```
check-patches → compile-client → buildreact → eslint → test-node → smoketest → 手工冒烟（第 8 节）
```
全部已有脚本：`npm run check-patches`（新增）、`compile-client`、`buildreact`、`eslint`、`test-node`、`smoketest`。

### 5.4 阶段隔离
每阶段一分支 + 一 tag；P3 内部按子系统分 commit，冲突解错只需 revert 一个子系统批次。

### 5.5 发布隔离
P5 的双通道：新内核进预览通道，正式通道保持 1.0.x，用户可以并存安装，出问题只影响愿意尝鲜的人。

### 5.6 专项风险对冲
| 风险点 | 对冲动作 |
| --- | --- |
| xterm 6 | P2a 单独一轮终端专项（20 个补丁文件 + 680 行 CSS） |
| Electron 43 | 签名/公证/安装器/权限提示单独验证；先只出 dmg 内测 |
| pnpm 迁移 | 出包脚本保持一套，包管理双轨验证 |
| 31 个消失文件 | P0 就列清单认领，不留在 P3 末尾才发现 |

---

## 6. 补丁分诊表（P0 交付物骨架）

| 类别 | 文件数（估） | 升级处理方式 |
| --- | --- | --- |
| 品牌与资源（`resources/`、图标、desktop/iss/spec 模板） | 19 + 部分 | 机械替换为主，随 1.149 模板重打一遍 |
| 构建链（`build/**`、`package.json`、`eslint.config.js`） | 26 | 优先按上游新结构重写，不试图 3-way merge（`.js`→`.ts`、`policies.ts` 已删除） |
| 工作台外壳与布局 | 31 | 人工重放，最重；`layout.ts`、`auxiliarybar`、`parts/chathistory` 需逐块解 |
| 终端 | 20 | 与 xterm 6 一起做（P2a → P3⑤） |
| 交互基础（contextview / hover / actionList / keybinding） | 约 8 | 人工解，接口改动小但影响面广（弹窗、编辑器悬浮、快捷键） |
| chat 挂点 | 4（+ 3 已改名） | 只保留"隐藏/禁用上游 UI"的最小改动，其余随上游 |
| 主题与欢迎页 CSS | 约 8 | 尽量外置到 `theme-aster` |
| 文档 / LICENSE / CI 配置 | 约 12 | 直接按 ours 保留 |
| `contrib/orbit`（753 文件） | 不参与 | 只在 P3 结束验证 3 个引用上游接口的文件 |

---

## 7. 31 个"上游已删除/改名"文件的挂点对照

| 当前路径 | 1.149.1 位置 / 对策 |
| --- | --- |
| `src/vs/editor/browser/services/hoverService/hoverService.ts` | → `src/vs/platform/hover/browser/hoverService.ts`（本仓库 `platform/hover/browser/hover.ts` 的补丁也要一起迁） |
| `src/vs/workbench/services/secrets/electron-sandbox/secretStorageService.ts` | → `.../electron-browser/secretStorageService.ts` |
| `src/vs/workbench/electron-sandbox/parts/dialogs/dialogHandler.ts` | → `src/vs/workbench/electron-browser/parts/dialogs/dialogHandler.ts` |
| `src/vs/workbench/electron-sandbox/actions/developerActions.ts` | → `.../electron-browser/actions/developerActions.ts` |
| `src/vs/workbench/services/auxiliaryWindow/electron-sandbox/auxiliaryWindowService.ts` | → `electron-browser/` 同名层 |
| `src/vs/workbench/contrib/chat/browser/chatWidget.ts` | → `contrib/chat/browser/widget/chatWidget.ts` |
| `src/vs/workbench/contrib/chat/browser/chatInputPart.ts` | → `contrib/chat/browser/widget/input/chatInputPart.ts` |
| `src/vs/workbench/contrib/chat/common/chatSessionStore.ts` | 随 chat 重构重定位，或改用 Aster 自己的会话存储 |
| `src/vs/workbench/test/electron-sandbox/workbenchTestServices.ts` | → `electron-browser` 层 |
| `src/vs/workbench/contrib/extensions/test/electron-sandbox/*.test.ts` | → 新层路径 |
| `build/gulpfile.{vscode,vscode.linux,vscode.web,reh}.js`、`build/hygiene.js` | → `build/gulpfile.*.ts`，按上游新结构重写本仓库改动（品牌、双版本号、destination 目录名） |
| `build/lib/{dependencies,extensions,mangle/index,policies}.js` | → `.ts`；`policies.ts` 上游删除，品牌策略改走 `product.json` 字段 |
| `build/linux/{debian,rpm}/*.js`、`build/linux/dependencies-generator.js`、`build/npm/dirs.js` | → `.ts`，同时把本仓库对包名/依赖的改动重放 |
| `package-lock.json`（根 + 3 个扩展） | → `pnpm-lock.yaml`，不再维护 |
| `src/vs/workbench/contrib/update/browser/media/releasenoteseditor.css` | 文件消失，改为主题/扩展层覆盖或放弃该细节 |

---

## 8. 冒烟与回归清单（每阶段必跑）

1. 启动无红屏、无未捕获异常、无"扩展宿主崩溃"
2. 打开文件夹 / 资源管理器 / 搜索 / 命令面板 / 快捷打开
3. 编辑器：语法高亮、跳转定义、Diff、多光标、合并编辑器、智能选择
4. 终端：新建、分屏、shell 集成、链接识别、复制粘贴、图像附件（xterm 6 影响最集中）
5. 弹窗与悬浮：hover、context menu、quick pick、action widget、通知（交互层补丁的验证点）
6. 布局：auxbar 宽度/隐藏、chathistory 区、标题栏、activity bar、panel（外壳补丁的验证点）
7. 扩展：从 marketplace 安装并激活一个扩展；内置扩展（simple-browser、git、markdown）正常
8. Aster：发消息、工具调用、Agents window、编辑应用、历史会话、设置页
9. 主题：Aster Light/Dark、水印/letterpress、图标
10. Remote-SSH / WSL 连接（内置扩展是自己维护的分支，单独回归）
11. 更新：`update/latest.json` 校验与自动更新流程（仅发布阶段）

---

## 9. 风险与回退

| 风险 | 影响 | 对策 | 回退 |
| --- | --- | --- | --- |
| pnpm 迁移打坏发布脚本 | 出不了包 | P2b 独立分支，保留 npm 脚本并行 | 回退 P2b，仅失去上游构建一致性 |
| xterm 6 接口变更 | 终端补丁全废 | P2a 终端专项 | 回退 P2a |
| Electron 43 签名/公证/权限 | 无法分发给用户 | 先 dmg 内测，逐平台验证 | 保 Electron 34 出包 |
| 31 个挂点文件消失 | 品牌/弹窗/hover/布局定制失效 | P0 认领 + P3⑧ 人工迁移 + 指纹校验兜底 | 单项回退 |
| 静默丢失（编译过但功能没了） | 用户直接感知 | 5.2 指纹校验 | 阻断合入 |
| `platform/browserView` 与上游同名目录语义撞车 | 浏览器面板双实现 | 只保留一套（建议保留 Aster 的 WebContentsView 实现并加 `aster` 前缀） | 改名隔离 |
| 上游 chat/sessions 与 Aster chat 抢 UI | 双聊天入口、混乱 | P4 明确只保留 Aster 入口 | 配置开关恢复 |

总体回退策略：`main` 始终是 1.99.0 内核的可用发布线；新内核在 `feat/kernel-1.149` 与预览通道上推进，任何阶段失败都不影响用户手上的版本。

---

## 10. 决策点（请选择一种推进方式）

| 方案 | 内容 | 工期 | 适用 |
| --- | --- | --- | --- |
| **A 全量单跳** | 跳过 P1 瘦身，直接 P0+P2+P3+P4+P5 | 4–6 周 | 急着要新内核，接受冲突解得更痛 |
| **B 瘦身 + 单跳 + 双通道（推荐）** | 本文完整方案 | 5–7.5 周 | 以"不影响现有功能"为第一优先 |
| **C 分站升级** | 1.99 → 1.11x → 1.13x → 1.149，每站出包回归 | 8–12 周 | 团队多人并行、需要持续可发版 |
| **D 保守先行** | 只做 P0 + P2a + P3（跳到一个工具链兼容档，如 1.10x，保留 npm/Electron 34/JS 构建） | 2–3 周 | 先要"离现在更近"，把最大风险（Electron 43 / pnpm / TS6）留到下一轮 |

---

## 11. 可复跑命令（附录）

```bash
# 1. 恢复分析工具（当前在备份 tag 上）
git checkout backup/vscode-1.149-upgrade -- scripts/upgrade-vscode/sync-upstream.mjs

# 2. 重新量化本仓库相对基线的改动 + 预演合并到目标版本
node scripts/upgrade-vscode/sync-upstream.mjs --base 1.99.0 --target 1.149.1

# 3. 产物
#    .git/aster-upgrade/report.md|report.json      人读/机读报告
#    .git/aster-upgrade/conflicts/                 每个冲突文件的三方合并结果
#    .git/aster-upgrade/base/  .git/aster-upgrade/theirs/   两版原始文件
```

本文件中各数字的来源：

| 数字 | 来源 |
| --- | --- |
| 基线 = 1.99.0 | 上游 `package.json` 逐字段比对（2.1 节） |
| 目标 = 1.149.1 | `https://update.code.visualstudio.com/api/update/darwin-arm64/stable/latest` |
| 1.149.1 工具链 | 上游 `package.json` / `.nvmrc`（2.3 节） |
| 179 补丁 / 274 冲突块 / 31 消失文件 | `.git/aster-upgrade/report.json`（`sync-upstream.mjs` 产出，可复跑） |
| 改动行数分布 | `diff -u .git/aster-upgrade/base/<path> <path>` 汇总 |
| 新子系统文件数 | 上游 1.149.0 文件树（`tree-1.149.0.json`） |