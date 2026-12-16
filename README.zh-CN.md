<div align="center">

# Aster Editor

**开源 AI 代码编辑器。模型由你选择，代码改动逐项可查。**

[English](./README.md) · **简体中文**

[**下载最新版**](https://github.com/ArongWang/Asrer/releases/latest) · [快速上手](#快速上手) · [近期更新](#近期更新) · [未来计划](#未来计划) · [文档](#文档)

[加入 Aster 编辑器 QQ 交流群](https://qm.qq.com/q/M5XjA2QukO) · [3312428832@qq.com](mailto:3312428832@qq.com)

</div>

从一段看不懂的代码开始，先问清它的调用关系，再让 Agent 拟定修改方案、编辑文件并运行测试。编辑器与独立的 **Agents 窗口**共享工作区、会话和改动，任务执行时，你可以继续在编辑器里读代码。

![编辑器与独立的 Agents 窗口并排显示](./docs/screenshots/aster-editor-agent-window.jpg)

## 快速上手

### 下载

在 [GitHub Releases](https://github.com/ArongWang/Asrer/releases) 中选择对应的安装包：

- **macOS · Apple Silicon** — `Aster-<version>-darwin-arm64.dmg`
- **Windows · x64** — `Aster-<version>-win32-x64-setup.exe`
- **Linux** — 请参照[从源码构建](#从源码构建)运行。

> **从 v1.1.3 或更早版本升级？** 旧版客户端无法验证新的更新签名，请先手动下载安装一次新版。

如果 macOS 提示无法验证应用，请先核对安装包是否来自本仓库，再前往**系统设置 → 隐私与安全性 → 仍要打开**。

### 连接模型

1. 打开项目文件夹，无需注册 Aster 账号。
2. 进入 **设置 → 服务商（Providers）**，选择 Anthropic、DeepSeek、OpenAI-Compatible 或 CCSwitch，按需填写 API Key 和服务地址。使用 Ollama、LM Studio 等本地服务时，选择 OpenAI-Compatible。
3. 获取模型列表，在**模型（Models）**中启用需要的模型。列表中没有的模型也可以按名称手动添加。

<details>
<summary>展开查看服务商与模型设置截图</summary>

![服务商设置与模型列表](./docs/screenshots/aster-settings-providers.jpg)

</details>

### 试试第一个任务

在聊天输入框中选择模式。以排查搜索页响应慢为例，你可以这样提问：

- **Normal · 理解代码**：「从输入关键词到发出搜索请求，中间经过了哪些函数？请标出相关文件。」
- **Plan · 制订方案**：「怎样避免每次按键都发请求？先比较方案，列出测试用例，暂时不要改代码。」
- **Agent · 执行任务**：「按确认的方案实现，运行相关测试，并展示改动。」

## 近期更新

### [v1.1.7](https://github.com/ArongWang/Asrer/releases/tag/v1.1.7) · 聊天附件与消息队列

- 任务需要临时调整时，可以停止当前回复，立即发送队列中的指定消息。
- **拖放文件，行内引用**：将文件或文件夹拖到聊天输入框中，松开鼠标即可在该位置插入引用标签。这样，一条消息里的不同指令就能分别对应不同文件。
- 支持选中并复制助手回复中的文字。
- 切换到编辑器或聊天窗口后，资源管理器仍会高亮选中的条目。

### [v1.1.6](https://github.com/ArongWang/Asrer/releases/tag/v1.1.6) · 行内引用与 MCP 设置

- 可以在消息正文中插入文件和文件夹引用，让每条指令旁边都能放上对应的资源。
- 在 MCP 设置中查看各服务提供的工具、重新加载服务，或直接打开配置文件。

### [v1.1.5](https://github.com/ArongWang/Asrer/releases/tag/v1.1.5) · 批量编辑与长任务处理

- Agent 编辑前先通读目标文件、规划改动，再通过 `ApplyPatch` 一次应用多处相关修改。
- 根据模型的上下文容量调整文件读取量。即使对话轮数很少，大段内容也能触发上下文压缩。
- 长时间运行的命令支持增量读取输出，不必反复返回已有日志。

[查看全部版本 →](https://github.com/ArongWang/Asrer/releases)

## 未来计划

- [ ] **AI 代码补全** — 计划在输入代码时，根据光标附近的上下文给出行内补全建议。尚未上线，发布时间待定。

## 功能

### 找到相关代码

可以按文件名、文本或[语义](./docs/SEMANTIC_CODEBASE_SEARCH.md)查找代码。不知道函数名时，描述功能也能通过工作区索引定位实现。遇到界面问题，还可以先在截图上圈出异常位置，再发给模型。

### 审查改动与工具调用

在对话中查看工具调用，在 **Changes** 中逐文件检查差异，必要时通过检查点回退改动。进入**设置 → 功能**，可分别配置文件编辑、终端命令和 MCP 工具是否需要手动批准。

### 自定义 Agent 的工作方式

- **[计划模式](./docs/plan-mode.md)与[子代理](./docs/aster-subagents.md)**：先审阅计划再实施，也可以把范围明确的调研任务交给独立的子代理。
- **[Customize](./docs/customize-marketplace.md)**：统一管理规则、技能、子代理和 MCP 服务，可对单个工作区或全部项目生效。
- **[浏览器自动化](./docs/browser-automation.md)**：让 Agent 在集成浏览器中检查页面，无需另外启动浏览器。
- **[自托管运行器](./docs/self-hosted-runner.md)**：在本机执行任务，或交给自己管理的另一台机器运行。

## 隐私与数据

服务商密钥、聊天历史和工作区索引保存在本机。**本地存储不等于离线推理。** 消息和相关代码会直接发送到你配置的模型端点。使用外部 MCP 服务或远程运行器前，请先确认它们会接收哪些项目数据。

## 从源码构建

请先安装[各平台所需依赖](./HOW_TO_CONTRIBUTE.md)。以下命令适用于 macOS 和 Linux，使用 `.nvmrc` 指定的 Node.js **20.18.2**：

```bash
git clone https://github.com/ArongWang/Asrer
cd Asrer
nvm use
npm install
npm run buildreact
npm run compile-client
./scripts/code.sh
```

日常开发可使用 `npm run watch`。修改 React 界面后，请先运行 `npm run buildreact`，再编译或启动监听。使用 `npm run test-node` 运行单元测试。

## 文档

- [文档索引](./docs/README.md) · [代码库导览](./ASTER_CODEBASE_GUIDE.md) · [编辑器功能](./docs/UPGRADE_EDITOR_FEATURES.md) · [macOS 打包](./docs/BUILD_MACOS.md)
- [参与贡献](./HOW_TO_CONTRIBUTE.md) · [仓库规范](./AGENTS.md) · [行为准则](./CODE_OF_CONDUCT.md) · [历史更新日志](./CHANGELOG.md)

## 交流与反馈

- **社区交流**：[加入 Aster 编辑器 QQ 交流群](https://qm.qq.com/q/M5XjA2QukO)
- **联系邮箱**：[3312428832@qq.com](mailto:3312428832@qq.com)
- **问题反馈与功能建议**：[GitHub Issues](https://github.com/ArongWang/Asrer/issues)
- **私下报告安全问题**：[安全政策](./SECURITY.md)

## 许可证

Aster 的新增与修改部分采用 [Apache 2.0](./LICENSE.txt) 许可。感谢 [VS Code](https://github.com/microsoft/vscode)（[MIT](./LICENSE-VS-Code.txt)）与 [Void Editor](https://github.com/voideditor/void)（Apache 2.0 与 MIT）提供的基础。详见 [NOTICE](./NOTICE)。
