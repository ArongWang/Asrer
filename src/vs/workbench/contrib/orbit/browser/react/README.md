# Aster React UI

The Aster sidebar, settings, plan editor, and other React surfaces live here. This is a **separate build pipeline** from the main TypeScript compile.

## Build

From the repo root:

```bash
npm run buildreact
```

Or from this directory:

```bash
node build.js          # one-shot
node build.js --watch  # continuous
```

Output: `out/` (bundled React consumed by the workbench).

## Pipeline

```
src/  →  src2/  (scope-tailwind)  →  out/  (tsup)
```

1. **src/** — source files (keep shallow: one folder deep)
2. **src2/** — Tailwind-scoped output (generated, do not edit)
3. **out/** — final bundle (generated, do not edit)

## Rules

1. **`.js` extensions on imports** — Every external import must end with `.js`:

   ```ts
   import { foo } from '../../../../../common/foo.js'  // ✅
   import { foo } from '../../../../../common/foo'     // ❌ breaks at runtime
   ```

2. **Shallow `src/`** — Keep source one folder deep so tsup externals detection works (see `tsup.config.js`).

3. **Rebuild before compile** — After changing React source, run `npm run buildreact` then reload the dev window (`Cmd+R`).

4. **Theming** — Use CSS variables from `src/styles.css` (`--void-*`, `--vscode-*`). Avoid hardcoded colors.

5. **Reuse components** — Extend existing components under `src/sidebar-tsx/components/` before adding new ones.

## Key directories

| Path | Contents |
|------|----------|
| `src/sidebar-tsx/` | Chat sidebar, tool result cards, mode selector |
| `src/aster-settings-tsx/` | Settings UI |
| `src/plan-editor-tsx/` | Plan markdown editor |
| `src/quick-edit-tsx/` | Ctrl+K quick edit overlay |
| `src/styles.css` | Global Aster React styles and theme tokens |

## Type checking

The main `src/tsconfig.json` project only includes `*.ts`, so React sources are checked by a
separate config that adds `*.tsx` and JSX:

```bash
npm run check-react
```

This is not optional busywork: esbuild compiles the bundles without type information, so a
reference to a renamed or deleted symbol builds fine and only blows up at runtime — a single
stale `accessor.get(ISomeRemovedService)` in `util/services.tsx` once blanked the whole
Settings page.

Legacy debt lives in `scripts/orbit-react-type-baseline.json` (files that were never
type-checked). Any error in a file **not** in that list fails the check. Burn the list down by
fixing a file, then:

```bash
npm run check-react:update-baseline
```

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `Failed to fetch dynamically imported module` | Check all imports end with `.js` |
| Build OOM | `NODE_OPTIONS="--max-old-space-size=8192" npm run buildreact` |
| Missing styles after reload | Wait a few seconds, reload dev window |
| Minify error with emoji in regex | Use Unicode escapes (e.g. `\u26A1` instead of `⚡`) |

See [HOW_TO_CONTRIBUTE.md](../../../../../../../HOW_TO_CONTRIBUTE.md) for full dev setup.
