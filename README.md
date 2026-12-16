<div align="center">

# Aster Editor

**An open-source AI code editor that lets you choose the model and review every change.**

**English** · [简体中文](./README.zh-CN.md)

[**Download**](https://github.com/ArongWang/Asrer/releases/latest) · [Quick start](#quick-start) · [What's new](#whats-new) · [Roadmap](#roadmap) · [Documentation](#documentation)

[QQ group](https://qm.qq.com/q/M5XjA2QukO) · [3312428832@qq.com](mailto:3312428832@qq.com)

</div>

Start with a question about a function, turn the answer into a plan, then let an agent edit files and run tests. The editor and the **Agents window** share the same workspace, conversations, and changes, so you can keep reading code while a task runs.

![Editor and Agents window side by side](./docs/screenshots/aster-editor-agent-window.jpg)

## Quick start

### Download

Choose an installer from [GitHub Releases](https://github.com/ArongWang/Asrer/releases):

- **macOS · Apple Silicon** — `Aster-<version>-darwin-arm64.dmg`
- **macOS · Intel** — `Aster-<version>-darwin-x64.dmg`
- **Windows · x64 / ARM64** — `Aster-<version>-win32-x64-setup.exe` / `Aster-<version>-win32-arm64-setup.exe`
- **Linux · x64 / ARM64** — DEB, RPM, or AppImage packages for each architecture.

> **Upgrading from v1.1.3 or earlier?** Install a newer release manually once. Older clients cannot verify updates signed with the new key.

On macOS, if the system cannot verify the app, confirm the download came from this repository before choosing **System Settings → Privacy & Security → Open Anyway**.

### Connect a model

1. Open a project folder. No Aster account is required.
2. In **Settings → Providers**, select Anthropic, DeepSeek, OpenAI-Compatible, or CCSwitch. Enter the API key and endpoint as needed. For a local model, use an OpenAI-compatible server such as Ollama or LM Studio.
3. Fetch the model list, then enable the models you want under **Models**. If a model is missing, add it by name.

<details>
<summary>Preview the provider and model settings</summary>

![Provider settings and model catalog](./docs/screenshots/aster-settings-providers.jpg)

</details>

### Try a first task

Choose a mode in the chat box. For example, to investigate a slow search page:

- **Normal** — “Trace a search from the input field to the network request. Which files should I read?”
- **Plan** — “How could we avoid sending a request on every keystroke? List the trade-offs and test cases before editing.”
- **Agent** — “Implement the agreed approach, run the relevant tests, and show me the diff.”

## What's new

### [v1.1.7](https://github.com/ArongWang/Asrer/releases/tag/v1.1.7) · Chat and queue controls

- Stop the current reply and send a queued message immediately when priorities change.
- **Drag and drop files inline.** Drop a file or folder into the chat box to insert a reference where you release it. Place each reference next to the instruction it belongs to, even when one message covers several files.
- You can now select and copy text from assistant replies.
- The file explorer keeps the selected item highlighted when focus moves elsewhere.
- Chat composer controls now have clearer states, spacing, and context usage feedback.
- Installers are available for macOS Intel and Apple Silicon, Windows x64 and ARM64, and Linux x64 and ARM64.

### [v1.1.6](https://github.com/ArongWang/Asrer/releases/tag/v1.1.6) · Inline references and MCP settings

- Insert file and folder references directly into a message, next to the instructions they belong to.
- Inspect the tools a server provides, reload it, or open its configuration from MCP settings.

### [v1.1.5](https://github.com/ArongWang/Asrer/releases/tag/v1.1.5) · Multi-edit patches and long tasks

- The agent reads the target file and plans its edits first. It can apply related changes together with `ApplyPatch`.
- File reads adapt to the model’s context budget. A few large messages can now trigger conversation compaction.
- Long-running commands return new output incrementally instead of repeating earlier logs.

[Browse all releases →](https://github.com/ArongWang/Asrer/releases)

## Roadmap

- [ ] **AI code completion** — Suggest code as you type, using the surrounding code for context. Planned; no release date yet.

## Features

### Find the right context

Search by filename, exact text, or [meaning](./docs/SEMANTIC_CODEBASE_SEARCH.md). A workspace index helps locate an implementation even when you don’t know the function name. For visual bugs, annotate a screenshot before attaching it to a chat.

### Review edits and tool calls

Follow tool calls in the conversation and inspect file diffs in **Changes**. Use checkpoints to roll back edits. Under **Settings → Features**, configure automatic approval separately for file edits, terminal commands, and MCP tools.

### Customize how agents work

- **[Plans](./docs/plan-mode.md) and [subagents](./docs/aster-subagents.md)** — Review a plan before implementation or delegate a focused research task to a separate agent.
- **[Customize](./docs/customize-marketplace.md)** — Manage rules, skills, subagents, and MCP servers for one workspace or all your projects.
- **[Browser automation](./docs/browser-automation.md)** — Give the agent access to the integrated browser to check a page without launching a separate browser.
- **[Self-hosted runner](./docs/self-hosted-runner.md)** — Run tasks locally or send them to a runner on a machine you manage.

## Privacy

Aster stores provider keys, chat history, and workspace indexes locally. **Local storage does not mean offline inference.** Messages and relevant code are sent directly to the model endpoint you configure. If you use an external MCP server or a remote runner, check what it receives before sharing sensitive project data.

## Build from source

Check the [platform prerequisites](./HOW_TO_CONTRIBUTE.md) first. On macOS or Linux, use Node.js **20.18.2** as specified in `.nvmrc`:

```bash
git clone https://github.com/ArongWang/Asrer
cd Asrer
nvm use
npm install
npm run buildreact
npm run compile-client
./scripts/code.sh
```

For development, use `npm run watch`. After changing the React UI, run `npm run buildreact` before compiling or starting watch mode. Run unit tests with `npm run test-node`.

## Documentation

- [Documentation index](./docs/README.md) · [Codebase guide](./ASTER_CODEBASE_GUIDE.md) · [Editor features](./docs/UPGRADE_EDITOR_FEATURES.md) · [macOS packaging](./docs/BUILD_MACOS.md)
- [Contributing](./HOW_TO_CONTRIBUTE.md) · [Repository guidelines](./AGENTS.md) · [Code of conduct](./CODE_OF_CONDUCT.md) · [Historical changelog](./CHANGELOG.md)

## Support

- **Community** — [Join the Aster Editor QQ group](https://qm.qq.com/q/M5XjA2QukO)
- **Email** — [3312428832@qq.com](mailto:3312428832@qq.com)
- **Bugs and feature requests** — [GitHub Issues](https://github.com/ArongWang/Asrer/issues)
- **Private security reports** — [Security policy](./SECURITY.md)

## License

Aster’s additions and modifications are licensed under [Apache 2.0](./LICENSE.txt). Thanks to [VS Code](https://github.com/microsoft/vscode) ([MIT](./LICENSE-VS-Code.txt)) and [Void Editor](https://github.com/voideditor/void) (Apache 2.0 and MIT) for the foundation. See [NOTICE](./NOTICE) for attribution.
