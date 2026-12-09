# Repository Guidelines

Guidelines for contributors and AI coding agents working in this repository.

## Project Structure

```
astereditor/
├── src/vs/workbench/contrib/orbit/   # All Aster-specific code
│   ├── common/                        # Types, settings, prompts, registries
│   ├── browser/                       # Workbench services, tools, React host
│   │   └── react/                     # React UI (separate build pipeline)
│   ├── electron-main/                 # LLM transport, OAuth, MCP, updates
│   └── test/                          # Aster unit tests
├── extensions/                        # Built-in VS Code extensions
├── build/                             # Gulp tasks and CI configs
├── scripts/                           # Dev launcher, release, install
├── docs/                              # Public documentation (see docs/README.md)
├── product.json                       # App identity, version, API URLs
└── test/                              # Upstream VS Code test runners
```

Generated outputs — never edit: `out/`, `.build/`.

## Build Commands

| Command | When to use |
|---------|-------------|
| `npm install` | First-time setup |
| `npm run watch` | Day-to-day development |
| `npm run compile-client` | Fastest compile check |
| `npm run compile` | Full compile (slow) |
| `npm run buildreact` | **Required** after any React source change |
| `./scripts/code.sh` | Launch dev Aster window (macOS/Linux) |
| `npm run test-node` | Run Aster + VS Code unit tests |
| `npm run eslint` / `npm run stylelint` | Lint touched files |

**Build order after React changes:** `npm run buildreact` → `compile` or `watch`.

Node version: **20.18.2** (`.nvmrc`). Run `nvm use`.

## React UI Pipeline

Location: `src/vs/workbench/contrib/orbit/browser/react/`

```
src/  →  src2/  (scope-tailwind)  →  out/  (tsup)
```

Run `node build.js` or `npm run buildreact` from repo root.

**Critical rules:**
- All external imports must end with `.js` (e.g. `../../../../../file.js`)
- `src/` must stay **one folder deep** for tsup externals detection

See [browser/react/README.md](./src/vs/workbench/contrib/orbit/browser/react/README.md).

## Where Aster Code Lives

| Concern | Path |
|---------|------|
| Chat modes & tool policies | `common/prompt/prompts.ts` |
| Provider settings | `common/orbitSettingsTypes.ts`, `common/modelCapabilities.ts` |
| Chat threads & checkpoints | `browser/chatThreadService.ts` |
| Tool execution | `browser/toolsService.ts` |
| LLM provider implementations | `electron-main/llmMessage/sendLLMMessage.impl.ts` |
| Sidebar React UI | `browser/react/src/sidebar-tsx/` |
| Subagents | `common/subAgentRegistry.ts`, `browser/subAgentOrchestratorService.ts` |
| Skills | `common/skillRegistry.ts`, `browser/skillLoader.ts` |
| MCP | `common/mcpService.ts`, `electron-main/mcpChannel.ts` |

Most Aster-specific code lives in `src/vs/workbench/contrib/orbit/`. See [ASTER_CODEBASE_GUIDE.md](./ASTER_CODEBASE_GUIDE.md) for architecture details.

## Styling

- Use theme tokens from `browser/react/src/styles.css` (`--void-*`, `--vscode-*`)
- Avoid hardcoded colors
- Match existing Tailwind patterns (`void-` prefix)
- Preserve responsive behavior and reduced-motion support

## Testing

- Aster tests: `src/vs/workbench/contrib/orbit/test/`
- Run: `npm run test-node`
- Match existing test naming and structure

## Documentation

- [README.md](./README.md) — project overview
- [ASTER_CODEBASE_GUIDE.md](./ASTER_CODEBASE_GUIDE.md) — architecture and codebase walkthrough
- [HOW_TO_CONTRIBUTE.md](./HOW_TO_CONTRIBUTE.md) — developer setup and build
- [CONTRIBUTING.md](./CONTRIBUTING.md) — contribution index
- [docs/](./docs/) — feature and release docs

## Commit & PR Guidelines

- Short, imperative commit messages
- Do not use AI to write PR descriptions
- Protected branches: `main`, `distro`, `release/*`
- Run targeted tests/lints for touched areas

## Gotchas

- `cli/` is a Rust CLI — separate from the TypeScript build
- `product.json` defines app identity (`orbitVersion`, API URLs)
- Watch daemon: `deemon npm run watch` / `deemon --kill npm run watch`
- Data folder: `.aster-editor` (VS Code heritage); user config uses `~/.aster/` for skills/agents
- Windows builds need VS 2022 build tools (see HOW_TO_CONTRIBUTE.md)
- Never commit API keys or tokens. Read them from VS Code settings or the environment,
  and run `npm run check-secrets` before pushing: `scripts/check-secrets.mjs` scans the
  working tree, the staged index (`--staged`, used by the hook) and all of `--all-history`.
- `git config core.hooksPath .githooks` enables the pre-commit secret guard in this clone.
  Deleting a committed secret is not enough — revoke it first, then rewrite history.
