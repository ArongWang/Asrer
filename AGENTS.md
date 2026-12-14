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

## Releasing and the auto-update manifest

- `update/latest.json` is what running apps poll (served from `main` via
  `raw.githubusercontent.com`). Clients verify an Ed25519 signature over a
  canonical JSON form and require every asset URL to live under
  `github.com/ArongWang/Asrer/releases/download/v<version>/`, so a manifest that
  disagrees with the repo or the version is treated as untrusted.
- The signing key is **never in the repo**: `~/aster-update-private.pem` (mode 600)
  or `ORBIT_UPDATE_SIGNING_KEY`. `*.pem` is gitignored.
- The matching public key is embedded twice and the two must stay identical:
  `src/vs/workbench/contrib/orbit/electron-main/orbitUpdateSignature.ts` and
  `scripts/verify-update-manifest.js`. Rotating the key means regenerating both
  plus a new build — existing installs keep checking against the old key.
- Publishing a tag is enough: `.github/workflows/release-manifest.yml` polls the
  release until both installers are attached, fills checksums from the assets'
  own `digest` field through `gh` (no 300 MB download), signs with
  `secrets.ORBIT_UPDATE_SIGNING_KEY`, and commits `update/latest.json` to `main`.
  The platform workflows keep `SKIP_MANIFEST=1` so a half-finished release can
  never publish a partial manifest.
- To repair a manifest by hand (or to publish one without re-running a build),
  use the same generator locally; `--require-platforms` makes it exit 3 instead
  of writing an incomplete file:

  ```bash
  node scripts/update-latest-json.js --version X.Y.Z --tag vX.Y.Z \
    --from-release vX.Y.Z --require-platforms darwin-arm64,win32-x64 \
    --merge --refuse-downgrade --signing-key "$HOME/aster-update-private.pem"
  node scripts/verify-update-manifest.js update/latest.json darwin-arm64
  git add update/latest.json && git commit -m "chore: update auto-update manifest for vX.Y.Z"
  git push origin main
  ```

  The same can be done in CI with `gh workflow run release-manifest.yml -f version=X.Y.Z`.

- The key was rotated for 1.1.4 after the inherited upstream key was lost. Builds
  at or below 1.1.3 embed the old key, so they cannot verify manifests signed from
  here on and need one manual install; auto-updating resumes from 1.1.4 onward.


# Aster Agent Safety and UI Consistency

## Instruction Priority
- Treat the latest user instruction as highest priority and execute exactly what was asked.
- If requirements conflict or are ambiguous, ask a focused clarification question before changing code.

## Edit Safety Gate
- Do not edit files with partial context. First inspect all directly related files, types, and call sites.
- Prefer no edit over a risky edit when confidence is low.
- Only apply changes once intent, impact, and integration points are clear.

## Reuse Before Creating
- Reuse existing Aster React components and wrappers before adding new components.
- Follow established composition patterns in `src/vs/workbench/contrib/orbit/browser/react/src/sidebar-tsx/components/` and existing mapping/registry patterns.
- Extend existing helpers/constants when possible instead of duplicating logic.

## Color and Styling Rules
- Use existing theme tokens and CSS variables (for example `--void-*` and `--vscode-*`) from `src/vs/workbench/contrib/orbit/browser/react/src/styles.css`.
- Avoid hardcoded colors unless there is a strong, documented exception.
- Keep styling consistent with existing utility/class patterns already used in Aster React UI.

## Responsiveness and Accessibility
- Preserve existing responsive behavior; do not regress small-screen layouts.
- When adding new UI, include responsive behavior consistent with current breakpoints and overflow handling patterns.
- Keep keyboard/focus behavior and reduced-motion support aligned with existing styles.

## Verification Before Finalizing
- Validate that changes do not break responsive layouts or existing component contracts.
- Run targeted checks/lints/tests when available for touched areas.
- If verification cannot be completed, clearly state what was not verified and why.
