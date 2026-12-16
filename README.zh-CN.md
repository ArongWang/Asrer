[点击链接加入群聊【Aster 编辑器】](https://qm.qq.com/q/M5XjA2QukO)

[English](./README.md) · **简体中文**

<div align="center">

# Aster Editor

**开源的本地优先 AI 代码编辑器。你的机器、你的密钥、你的代码。**

[下载](#下载) · [功能](#功能) · [模型](#模型与服务商) · [从源码构建](#从源码构建) · [文档](#文档) · [QQ 交流群](https://qm.qq.com/q/M5XjA2QukO) · [联系](mailto:3312428832@qq.com)

</div>

Aster Editor 是一款开源 AI 代码编辑器，基于 [VS Code](https://github.com/microsoft/vscode) 构建，并经由 [Void Editor](https://github.com/voideditor/void) 延续而来。Agent 会阅读你的代码库，通过可见且可审批的步骤调用工具，并把每次改动作为可审查的变更流式呈现；与此同时，你的消息从本机直接发往你所选择的服务商。

没有 Aster 账号，没有托管后端，路径中间也没有代理。服务商密钥、聊天历史和索引都保存在你自己的磁盘上。

本仓库包含完整桌面端程序：Electron 主进程、承载 Aster 全部逻辑的 `orbit` workbench contribution、React 聊天界面，以及打包与发布流水线。

## 界面

<div align="center">
<img src="./docs/screenshots/aster-editor-agent-window.jpg" alt="Aster 编辑器与 Agents 窗口" width="1000">
</div>

IDE 与 **Agents 窗口** 共享会话、改动与工作区。用日常语言描述任务，Agent 会读代码库、改文件、跑命令并汇报结果。

<div align="center">
<img src="./docs/screenshots/aster-settings-providers.jpg" alt="Aster 设置：服务商与模型目录" width="860">
</div>

设置 → **服务商**：填入 API Key 后「获取模型」，再在「模型」页勾选要显示的模型。

## 功能

| 能力 | 说明 |
|---|---|
| **Agent 模式** | 面向工作区的完整 Agent 循环：读取、搜索、编辑、执行命令，并支持逐工具审批策略。 |
| **Plan 模式** | 「调研 → 澄清 → 设计 → 成文」的流程，在动代码之前先产出方案，随后一键 **Build** 交给 Agent 实施。 |
| **子代理** | 主 Agent 可把边界清晰的任务委派给隔离的子 Agent，工具权限受限，结果以结构化摘要返回。 |
| **Agents 窗口** | 独立的 Agent 窗口，与 IDE 共享会话、变更与工作区，两者可同时使用。 |
| **检查点与变更审查** | 检查、回滚、重放编辑；Agent 工作时 **Changes** 面板与文件树实时刷新。 |
| **Customize 中心** | 统一管理 MCP 服务、Skills、子代理与 Rules，支持 **用户级** 与 **工作区级** 两种作用域，并内置一键安装的 **Marketplace**。 |
| **MCP** | 接入外部 Model Context Protocol 服务，或直接使用内置服务。 |
| **语义代码库检索** | 每个工作区独享的私有向量索引，以 `CodebaseSearch` 工具形式开放给 Chat、Plan、Agent 与只读子代理。 |
| **浏览器自动化** | 内置 `aster-ide-browser` MCP 服务：16 个工具通过 CDP 驱动集成浏览器，无需另外启动 Chrome。 |
| **自托管 Runner** | 把 Agent 任务派发到你自己机器或服务器上的 runner 进程，在输入框的 **Local / Self-hosted Runner** 之间切换。 |
| **图片标注** | 在发送给模型之前，于全尺寸绘图界面中标注附件截图。 |
| **自带模型** | **4 个服务商**：Anthropic、DeepSeek、OpenAI 兼容端点（云端或本地）、CCSwitch 网关。也可手动填入任意模型名。 |

熟悉的 VS Code 编辑体验、扩展、终端、调试与快捷键全部保留。Aster 自身的代码位于 `src/vs/workbench/contrib/orbit/`。

### Agent 工具

Agent 只通过一套固定、可审计的工具工作，没有「自由操作界面」这类黑盒。每次调用都会在会话里展示参数，文件改动以可审查的 diff 流式呈现。

| 工具 | 作用 | 审批 |
|---|---|---|
| `Read` | 读取文件：文本、图片（JPEG/PNG/GIF/WebP）与 PDF | 只读 |
| `Glob` | 按模式找文件，按修改时间倒序并分页 | 只读 |
| `Grep` | 基于 ripgrep 的内容检索，支持路径/glob 过滤与多种输出模式 | 只读 |
| `CodebaseSearch` | 在工作区私有向量索引上做语义检索 | 只读 |
| `read_lint_errors` | 读取被改动文件的当前诊断信息 | 只读 |
| `StrReplace` | 精确字符串替换，以 diff 流式呈现，替换后重算 lint | **编辑** |
| `Write` | 新建或覆盖文件 | **编辑** |
| `Shell` | 长驻 shell 会话，可设超时，支持后台运行 | **终端** |
| `AwaitShell` | 等待后台命令，可按输出模式匹配 | **终端** |
| `TodoWrite` | 维护驱动进度面板的任务清单 | 自动 |
| `AskQuestion` | 遇到歧义时以多选项方式向你提问，而不是猜 | 自动 |
| `task` | 把边界清晰的任务委派给子代理（工具受限），结果以结构化摘要返回 | 自动（按子代理策略） |
| `skill` | 把某个技能的说明加载进上下文 | 自动 |
| `create_plan` · `read_plan` · `update_plan_section` · `add_plan_todo` · `mark_plan_item_complete` | 仅 Plan 模式：起稿、读取与更新方案文档 | 自动 |
| MCP 工具 | 你所配置的 MCP 服务暴露的全部工具，按各自名称调用 | **MCP 工具** |

标为 **自动** 的工具直接执行；**编辑**、**终端**、**MCP 工具** 三类会停在审批卡片上，按钮为 **Skip · Always allow · Run/Approve**，设置 → 功能选项 里也有对应的三个自动批准开关；只读子代理仅能使用只读类工具。文件访问被限制在工作区内，并叠加路径、软链接、URI 协议与 SSRF 防护。

## 下载

Aster 目前处于 **beta** 阶段。预构建安装包：

| 平台 | 产物 |
|---|---|
| macOS（Apple Silicon） | `Aster-<version>-darwin-arm64.dmg` |
| Windows（x64） | `Aster-<version>-win32-x64-setup.exe` |

请在 [Releases](https://github.com/ArongWang/Asrer/releases) 页面获取。

**一行安装（macOS 与 Linux）：** 安装脚本读取 `update/latest.json`，该清单仍在迁移到新发布流程中，目前指向较早的构建，清单就绪前请直接用上方的 Release 安装包。

```bash
curl -fsSL https://raw.githubusercontent.com/ArongWang/Asrer/main/install.sh | bash
```

清单发布后，安装脚本会在写入磁盘前校验其 Ed25519 签名、安装包校验和以及应用签名。

**macOS Gatekeeper 提示。** 构建使用 ad-hoc 签名，尚未通过 Apple 公证，因此通过浏览器下载的 `.dmg` 会被隔离，macOS 会提示 *“Apple 无法验证 Aster 是否包含恶意软件”*。用以下任一种流程批准一次即可：

- 右键 `Aster.app` → **打开** → **仍要打开**，或
- 系统设置 → 隐私与安全性 → **仍要打开**

Linux 目前没有发布产物，请按下文步骤从源码构建。

## 首次运行

1. 在 Aster 中打开一个文件夹。
2. 进入 **Settings → Providers**，为 Anthropic、DeepSeek、OpenAI-Compatible 或 CCSwitch 填入 API key，获取模型列表，再在 **Models** 里勾选要用的模型。无需登录。
3. 在输入框选择模式：**Normal** 用于提问，**Plan** 先做设计，**Agent** 直接实施。
4. 用 <kbd>⌘L</kbd>（Add Selection to Chat）和 <kbd>⌘⇧L</kbd>（New Chat）把上下文送入 Agent。

## 模型与服务商

| 服务商 | 认证 | 说明 |
|---|---|---|
| **Anthropic** | API key | Anthropic Messages API，base URL 可覆盖 |
| **DeepSeek** | API key | DeepSeek 的 OpenAI 风格接口 |
| **OpenAI-Compatible** | API key + base URL | 任意 OpenAI 兼容端点，云端或本地：Ollama、vLLM、LM Studio、llama.cpp |
| **CCSwitch** | API key | Responses API 网关，固定 `https://ccswitch.top`；模型目录 <https://ccswitch.top/models> |

拉取模型目录在主进程完成，API key 不会进入渲染进程。每个模型行可单独设定 **上下文窗口 / 图像输入 / 推理强度**；只持久化端点声明或你手动改过的字段，其余沿用 Aster 内置启发式。目录里没有的模型可按名称手动添加，因此服务商发布新模型无需等待编辑器更新。

## 从源码构建

需要 Node **20.18.2**（见 `.nvmrc`），先执行 `nvm use`。

```bash
git clone https://github.com/ArongWang/Asrer
cd Asrer
npm install
./scripts/code.sh        # 启动开发版应用（macOS / Linux）
```

| 命令 | 使用场景 |
|---|---|
| `npm run watch` | 日常开发 |
| `npm run compile-client` | 最快的编译检查 |
| `npm run compile` | 完整编译（较慢） |
| `npm run buildreact` | 改动 `browser/react/` 后 **必须** 执行 |
| `npm run test-node` | Aster + VS Code 单元测试 |
| `npm run eslint` / `npm run stylelint` | 对改动文件做 lint |

各平台的前置依赖（Xcode、VS 2022 build tools、`build-essential`、`libsecret` 等）见 [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md)。

## 项目结构

```
src/vs/workbench/contrib/orbit/   Aster 专有代码
├── common/                       类型、设置、提示词、注册表
├── browser/                      Workbench 服务、工具、React 宿主
│   └── react/                    React 界面（独立构建流水线）
├── electron-main/                LLM 传输、MCP、更新
└── test/                         Aster 单元测试
extensions/                       内置 VS Code 扩展
build/                            Gulp 任务与 CI 配置
scripts/                          开发启动器、安装、发布
docs/                             功能与构建文档
product.json                      应用标识、版本、API 地址
```

`out/` 与 `.build/` 中的生成产物永远不要手工修改。

## 文档

| 文档 | 说明 |
|---|---|
| [ASTER_CODEBASE_GUIDE.md](./ASTER_CODEBASE_GUIDE.md) | 代码库运作方式：进程、服务、LLM 链路、聊天模式、Apply |
| [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md) | 开发环境搭建、构建与 PR 规范 |
| [AGENTS.md](./AGENTS.md) | 面向贡献者与 AI Agent 的仓库约定 |
| [docs/README.md](./docs/README.md) | 完整文档索引 |
| [docs/plan-mode.md](./docs/plan-mode.md) | Plan 模式流程、工具与方案文件格式 |
| [docs/aster-subagents.md](./docs/aster-subagents.md) | 子代理架构与用法 |
| [docs/customize-marketplace.md](./docs/customize-marketplace.md) | Customize 中心、作用域与 Marketplace |
| [docs/SEMANTIC_CODEBASE_SEARCH.md](./docs/SEMANTIC_CODEBASE_SEARCH.md) | 基于 Ollama 的本地向量索引 |
| [docs/browser-automation.md](./docs/browser-automation.md) | 内置 `aster-ide-browser` MCP 服务 |
| [docs/UPGRADE_EDITOR_FEATURES.md](./docs/UPGRADE_EDITOR_FEATURES.md) | 1.150.0 编辑器基线带来的改动：查找序号、链接识别、移动行、反转行 |
| [docs/self-hosted-runner.md](./docs/self-hosted-runner.md) | 配对流程与在自有 runner 上执行任务 |
| [docs/BUILD_MACOS.md](./docs/BUILD_MACOS.md) | macOS 打包、签名与自动更新 |
| [CHANGELOG.md](./CHANGELOG.md) | 截至 0.5.4 的历史变更记录；1.1.x 及以后见 [Releases](https://github.com/ArongWang/Asrer/releases) |

## Aster 代码分布

| 关注点 | 路径 |
|---|---|
| 聊天模式与工具策略 | `common/prompt/prompts.ts` |
| 服务商设置与模型目录 | `common/orbitSettingsTypes.ts`、`common/modelCapabilities.ts` |
| 会话、流式输出、检查点 | `browser/chatThreadService.ts` |
| 工具执行 | `browser/toolsService.ts` |
| 各服务商 HTTP 实现 | `electron-main/llmMessage/sendLLMMessage.impl.ts` |
| 侧边栏与聊天界面（React） | `browser/react/src/sidebar-tsx/` |
| 子代理 | `common/subAgentRegistry.ts`、`browser/subAgentService.ts` |
| MCP | `common/mcpService.ts`、`electron-main/mcpChannel.ts` |
| 自托管 Runner | `browser/runnerService.ts`、`common/runner/` |

## 隐私

- **没有 Aster 账号与后端。** 自 0.5.4 起，登录、用量页面与托管服务商均已移除；遗留凭据会在启动时清除。
- **没有任何统计或遥测。** Aster 不含使用统计：第三方分析客户端、机器标识以及后台心跳均已移除，你的使用行为不会离开本机。
- **密钥与历史本地存放。** 服务商密钥保存在 Aster 设置中，会话保存在 Aster 的工作区存储里，不会写入你的仓库。
- **直连传输。** 消息从编辑器直接发往你配置的服务商端点。工具被限定在工作区内，并带有路径、符号链接、URI scheme 与 SSRF 防护。
- **可校验的更新。** 发布清单使用 Ed25519 签名，安装包在应用更新前做 SHA-256 校验。

## 贡献

欢迎各类贡献：缺陷报告、功能建议、文档与代码。

1. 阅读 [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md) 与 [AGENTS.md](./AGENTS.md)。
2. 动手前先查看未关闭的 [issues](https://github.com/ArongWang/Asrer/issues)。
3. 为改动范围运行相应的测试与 lint。
4. 推送前执行 `npm run check-secrets`，它会扫描工作树、暂存区与历史记录。
5. 参与前请阅读 [行为准则](./CODE_OF_CONDUCT.md)。

## 许可证

Aster 的新增与修改部分采用 **Apache License 2.0**。VS Code 基线为 **MIT** 许可，Void 基线同时包含 Apache-2.0 与 MIT 组件。

详见 [LICENSE.txt](./LICENSE.txt)、[LICENSE-VS-Code.txt](./LICENSE-VS-Code.txt) 与 [NOTICE](./NOTICE)。

## 支持

- [GitHub issues](https://github.com/ArongWang/Asrer/issues) — 缺陷与功能请求
- [点击链接加入群聊【Aster 编辑器】](https://qm.qq.com/q/M5XjA2QukO) — 社区交流与互助
- [3312428832@qq.com](mailto:3312428832@qq.com) — 直接联系
- [SECURITY.md](./SECURITY.md) — 私下上报安全漏洞

<div align="center">

感谢 [Void](https://github.com/voideditor/void) 与 [VS Code](https://github.com/microsoft/vscode) 打下的基础。

</div>