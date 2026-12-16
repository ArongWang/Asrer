[Join the Aster Editor QQ group](https://qm.qq.com/q/M5XjA2QukO)

**English** · [简体中文](./README.zh-CN.md)

<div align="center">

# Aster Editor

**An open-source, local-first AI code editor. Your machine, your keys, your code.**

[Download](#download) · [Features](#features) · [Models](#models--providers) · [Build from source](#build-from-source) · [Docs](#documentation) · [QQ Group](https://qm.qq.com/q/M5XjA2QukO) · [Contact](mailto:3312428832@qq.com)

</div>

Aster Editor is an open-source AI code editor built on [VS Code](https://github.com/microsoft/vscode) (base 1.150.0) by way of [Void Editor](https://github.com/voideditor/void). Agents read your codebase, call tools through visible and approvable steps, and stream every edit as a reviewable change — while your messages travel from your machine directly to the provider you picked.

There is no Aster account, no hosted backend, and no proxy in the path. Provider keys, chat history, and indexes stay on your disk.

This repository holds the full desktop app: the Electron main process, the `orbit` workbench contribution where Aster's logic lives, the React chat UI, and the packaging/release pipeline.

## Screenshot

<div align="center">
<img src="./docs/screenshots/aster-editor-agent-window.jpg" alt="Aster Editor with the Agents window open beside the editor" width="1000">
</div>

The IDE and the **Agents window** share threads, changes, and workspaces. Describe the task in plain language and the agent reads the codebase, edits files, runs commands, and reports back.

<div align="center">
<img src="./docs/screenshots/aster-settings-providers.jpg" alt="Aster Settings: providers and model catalog" width="860">
</div>

Settings → **Providers**: paste an API key, fetch the provider's model catalog, then choose which models appear under **Models**.

## Features

| Capability | What you get |
|---|---|
| **Agent mode** | Full agent loop over your workspace — read, search, edit, and run commands, with per-tool approval policies. |
| **Plan mode** | A research → clarify → design → document workflow that drafts a plan before touching code, then hands off to a one-click **Build**. |
| **Subagents** | Parent agents delegate bounded tasks to isolated child agents with restricted tool policies and structured summaries back. |
| **Agents window** | A standalone agent window that shares threads, changes, and workspaces with the IDE, so both stay usable at once. |
| **Checkpoints & change review** | Inspect, revert, and replay edits; the **Changes** tab and file explorer update live while an agent works. |
| **Customize hub** | One place to manage MCP servers, Skills, Subagents, and Rules at **User** or **Workspace** scope — plus a **Marketplace** for one-click installs. |
| **MCP** | Connect external Model Context Protocol servers, or use the built-in ones. |
| **Semantic codebase search** | A private per-workspace embedding index exposed to Chat, Plan, Agent, and read-only subagents as the `CodebaseSearch` tool. |
| **Browser automation** | Built-in `aster-ide-browser` MCP server: 16 tools driving the integrated browser over CDP, no separate Chrome to launch. |
| **Self-hosted runner** | Route agent tasks to a runner process on your own machine or server; switch between **Local** and **Self-hosted Runner** in the composer. |
| **Image annotation** | Mark up attached screenshots in a full-size drawing editor before sending them to a model. |
| **Bring your own model** | **4 providers** — Anthropic, DeepSeek, OpenAI-compatible endpoints (cloud or local), and the CCSwitch gateway. Any model name can also be added by hand. |

Familiar VS Code editing, extensions, terminal, debugging, and keybindings are all still there. Aster's own code lives in `src/vs/workbench/contrib/orbit/`.

### Agent tools

The agent works through a fixed, auditable tool set — no free-form screen control. Every call appears in the transcript with its arguments, and file edits stream in as reviewable diffs.

| Tool | What it does | Approval |
|---|---|---|
| `Read` | Read a file — text, images (JPEG/PNG/GIF/WebP) and PDFs | read-only |
| `Glob` | Find files by pattern, newest first, paged | read-only |
| `Grep` | ripgrep-backed content search with path/glob filters and output modes | read-only |
| `CodebaseSearch` | Semantic search over the workspace's private embedding index | read-only |
| `read_lint_errors` | Current diagnostics for the files it touched | read-only |
| `StrReplace` | Exact string replacement, streamed as a diff, lint recomputed after | **edits** |
| `Write` | Create or overwrite a file | **edits** |
| `Shell` | Long-lived shell session with a configurable timeout, including backgrounded runs | **terminal** |
| `AwaitShell` | Wait for a backgrounded shell, optionally until a pattern matches | **terminal** |
| `TodoWrite` | Maintain the task list that drives the progress UI | auto |
| `AskQuestion` | Ask you a multiple-choice question mid-task instead of guessing | auto |
| `task` | Delegate a bounded job to a subagent with restricted tools, structured summary back | auto (subagent policy) |
| `skill` | Load a skill's instructions into context | auto |
| `create_plan` · `read_plan` · `update_plan_section` · `add_plan_todo` · `mark_plan_item_complete` | Plan mode only: draft, read and update the plan document | auto |
| MCP tools | Every tool exposed by your configured MCP servers, called by its own name | **MCP tools** |

Tools marked **auto** run without prompting. **edits**, **terminal** and **MCP tools** pause on an approval card with **Skip · Always allow · Run/Approve**, and Settings → Features carries the matching three auto-approve switches. A read-only subagent may only use the read-only rows. File access stays inside the workspace, behind path, symlink, URI-scheme and SSRF guards.

## Download

Aster is in **beta**. Prebuilt installers:

| Platform | Asset |
|---|---|
| macOS (Apple Silicon) | `Aster-<version>-darwin-arm64.dmg` |
| Windows (x64) | `Aster-<version>-win32-x64-setup.exe` |

Grab them from [Releases](https://github.com/ArongWang/Asrer/releases).

**One-line install (macOS and Linux):** the installer reads `update/latest.json`, which is still being migrated to the new release manifest and currently resolves an older build — install from the release asset above until that lands.

```bash
curl -fsSL https://raw.githubusercontent.com/ArongWang/Asrer/main/install.sh | bash
```

Once the manifest is published, the installer verifies its Ed25519 signature, the package checksum, and the app signature before writing to disk.

**macOS Gatekeeper note.** Builds are ad-hoc signed and not Apple-notarized, so a `.dmg` downloaded through a browser is quarantined and macOS reports *"Apple could not verify Aster is free of malware."* Approve it once with either flow:

- Right-click `Aster.app` → **Open** → **Open Anyway**, or
- System Settings → Privacy & Security → **Open Anyway**

Linux has no published release artifact today; build from source with the steps below.

## First run

1. Open a folder in Aster.
2. Open **Settings → Providers**, paste an API key for Anthropic, DeepSeek, OpenAI-Compatible, or CCSwitch, fetch the model catalog, then pick the models you want under **Models**. No sign-in needed.
3. Choose a mode in the composer: **Normal** for questions, **Plan** to design first, **Agent** to implement.
4. Use <kbd>⌘L</kbd> (Add Selection to Chat) and <kbd>⌘⇧L</kbd> (New Chat) to route context into the agent.

## Models & providers

| Provider | Auth | Notes |
|---|---|---|
| **Anthropic** | API key | Anthropic Messages API; the base URL can be overridden |
| **DeepSeek** | API key | DeepSeek's OpenAI-style API |
| **OpenAI-Compatible** | API key + base URL | Any OpenAI-compatible endpoint, cloud or local — Ollama, vLLM, LM Studio, llama.cpp |
| **CCSwitch** | API key | Responses API gateway pinned to `https://ccswitch.top`; catalog at <https://ccswitch.top/models> |

Fetching a catalog happens in the main process, so the API key never reaches the renderer. Each model row exposes its **context window**, **image input**, and **reasoning effort**; only fields the endpoint declares or you edit are persisted, everything else keeps Aster's built-in heuristics. Models that a catalog does not list can be added by name, so a new model release does not require an editor update.

## Build from source

Node **20.18.2** (`.nvmrc`) is required — run `nvm use` first.

```bash
git clone https://github.com/ArongWang/Asrer
cd Asrer
npm install
./scripts/code.sh        # launch the dev app (macOS / Linux)
```

| Command | When to use |
|---|---|
| `npm run watch` | Day-to-day development |
| `npm run compile-client` | Fastest compile check |
| `npm run compile` | Full compile (slow) |
| `npm run buildreact` | **Required** after any change under `browser/react/` |
| `npm run test-node` | Aster + VS Code unit tests |
| `npm run eslint` / `npm run stylelint` | Lint touched files |

Platform prerequisites (Xcode, VS 2022 build tools, `build-essential`, `libsecret`, …) are listed in [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md).

## Project layout

```
src/vs/workbench/contrib/orbit/   All Aster-specific code
├── common/                       Types, settings, prompts, registries
├── browser/                      Workbench services, tools, React host
│   └── react/                    React UI (separate build pipeline)
├── electron-main/                LLM transport, MCP, updates
└── test/                         Aster unit tests
extensions/                       Built-in VS Code extensions
build/                            Gulp tasks and CI configuration
scripts/                          Dev launcher, install, release
docs/                             Feature and build documentation
product.json                      App identity, version, API URLs
```

Generated output in `out/` and `.build/` is never edited by hand.

## Documentation

| Document | Description |
|---|---|
| [ASTER_CODEBASE_GUIDE.md](./ASTER_CODEBASE_GUIDE.md) | How the codebase works: processes, services, the LLM pipeline, chat modes, Apply |
| [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md) | Developer setup, build, and PR guidelines |
| [AGENTS.md](./AGENTS.md) | Repository conventions for contributors and AI agents |
| [docs/README.md](./docs/README.md) | Full documentation index |
| [docs/plan-mode.md](./docs/plan-mode.md) | Plan mode workflow, tools, and plan file format |
| [docs/aster-subagents.md](./docs/aster-subagents.md) | Subagent architecture and usage |
| [docs/customize-marketplace.md](./docs/customize-marketplace.md) | Customize hub, scopes, and the Marketplace |
| [docs/SEMANTIC_CODEBASE_SEARCH.md](./docs/SEMANTIC_CODEBASE_SEARCH.md) | Local embedding index with Ollama |
| [docs/browser-automation.md](./docs/browser-automation.md) | The built-in `aster-ide-browser` MCP server |
| [docs/UPGRADE_EDITOR_FEATURES.md](./docs/UPGRADE_EDITOR_FEATURES.md) | What moved in the 1.150.0 editor base: find numbering, link detection, line moves, line reversal |
| [docs/self-hosted-runner.md](./docs/self-hosted-runner.md) | Pairing and running agent tasks on your own runner |
| [docs/BUILD_MACOS.md](./docs/BUILD_MACOS.md) | macOS packaging, signing, and auto-update |
| [CHANGELOG.md](./CHANGELOG.md) | Historical changelog up to 0.5.4; 1.1.x and newer are documented in [Releases](https://github.com/ArongWang/Asrer/releases) |

## Where Aster code lives

| Concern | Path |
|---|---|
| Chat modes and tool policies | `common/prompt/prompts.ts` |
| Provider settings and model catalog | `common/orbitSettingsTypes.ts`, `common/modelCapabilities.ts` |
| Chat threads, streaming, checkpoints | `browser/chatThreadService.ts` |
| Tool execution | `browser/toolsService.ts` |
| Per-provider HTTP implementations | `electron-main/llmMessage/sendLLMMessage.impl.ts` |
| Sidebar and chat UI (React) | `browser/react/src/sidebar-tsx/` |
| Subagents | `common/subAgentRegistry.ts`, `browser/subAgentService.ts` |
| MCP | `common/mcpService.ts`, `electron-main/mcpChannel.ts` |
| Self-hosted runner | `browser/runnerService.ts`, `common/runner/` |

## Privacy

- **No analytics, ever.** Aster ships no usage tracking or telemetry: the third-party analytics client, its machine identifiers, and its background heartbeat are removed. Nothing about how you use the editor leaves your machine.
- **No Aster account or backend.** Sign-in, usage pages, and the hosted provider are gone as of 0.5.4; leftover credentials are removed on startup.
- **Keys and history are local.** Provider keys live in Aster's settings, and chats are stored in Aster's workspace storage, not in your repository.
- **Direct transport.** Messages go from the editor to the provider endpoint you configured. Tools are limited to the workspace, with path, symlink, URI-scheme, and SSRF guards.
- **Verified updates.** Release manifests are Ed25519-signed and packages are SHA-256 verified before an update is applied.

## Contributing

Contributions are welcome — bug reports, feature ideas, docs, and code.

1. Read [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md) and [AGENTS.md](./AGENTS.md).
2. Check open [issues](https://github.com/ArongWang/Asrer/issues) before starting larger work.
3. Run the targeted tests and lint for the areas you touched.
4. Run `npm run check-secrets` before pushing — it scans the working tree, the staged index, and history.
5. Read the [Code of Conduct](./CODE_OF_CONDUCT.md) before participating.

## License

Aster's additions and modifications are licensed under the **Apache License 2.0**. The VS Code base is **MIT** licensed, and the Void base contains both Apache-2.0 and MIT components.

See [LICENSE.txt](./LICENSE.txt), [LICENSE-VS-Code.txt](./LICENSE-VS-Code.txt), and [NOTICE](./NOTICE) for full details.

## Support

- [GitHub issues](https://github.com/ArongWang/Asrer/issues) — bugs and feature requests
- [Join the Aster Editor QQ group](https://qm.qq.com/q/M5XjA2QukO) — community support and discussion
- [3312428832@qq.com](mailto:3312428832@qq.com) — direct contact
- [SECURITY.md](./SECURITY.md) — private vulnerability reporting

<div align="center">

Thanks to [Void](https://github.com/voideditor/void) and [VS Code](https://github.com/microsoft/vscode) for the foundation this project stands on.

</div>