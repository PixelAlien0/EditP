# Repository Rules & Overhaul Guidelines (BAR EditP)

Single source of truth for contributors and coding agents. Decisions that intentionally change a rule or boundary must be recorded in `docs/architecture/adr-*.md`.

## 1. Tiered Rules

### Tier 1 — Hard Invariants (Never Break)
Enforced by CI (`npm run test:bar-runtime` + `npm run verify` + `npm run test:e2e`).
- **Project Schema & Persistence**: Keep `src/project/projectDocument.js` (`v1.9`+), LocalStorage persistence, and checkpoint recovery backward-compatible. Any schema change requires a migration path and fixture test.
- **Atomic History**: Coupled multi-field mutations must go through `transactProject` in `src/state/useProjectStore.js` (ADR-001) so undo/redo never captures partial states.
- **Validation & Safety**: Respect parameter bounds (`src/controllers/useProjectValidation.js`), projectile interceptors (`src/config/behaviorInterceptor.js`), and clone root unwinding (`resolveCloneRootId(id)`).
- **BAR Lua Parity**: Keep generated `tweakdefs` / `tweakunits` deterministic and runtime-safe (`src/utils/luaCompaction.js`, `src/utils/tweakSerializer.js`, `src/utils/carrierRuntimeSafety.js`). Changes to compilation require golden fixture/snapshot updates and passing `npm run test:bar-runtime`.
- **Untrusted Input Safety**: Never execute imported community Lua or lobby bundles in the browser; inspect statically only.
- **Classification Filters**: Maintain domain-aware filter logic (OR within Type/Tier domains, AND across domains).

### Tier 2 — Architecture Boundaries (Change via ADR)
- **Central Store (ADR-001)**: One reducer-backed store (`src/state/useProjectStore.js`) owns persistent project data. Keep transient UI state local.
- **Focused Controllers (ADR-002)**: Keep `src/App.jsx` as composition root; place domain workflows in `src/controllers/`.
- **Canonical Weapon Schema (ADR-003)**: `src/config/weaponParameters.js` is the single source of truth for weapon UI metadata, compiler Lua path, value typing, and legacy aliases.
- **Pinned BAR Data**: Never fetch game definitions from GitHub in the browser. Refresh `src/data/` deliberately via `npm run sync-*` scripts.
- **Feature Flags**: Declare runtime flags and lifecycle states (`experimental`, `beta`, `ga`, `deprecated`, `locked`) in `src/config/featureCapabilities.js` (`FEATURE_FLAGS`).

### Tier 3 — UI & Style Conventions (Overhaulable)
- **Theme Tokens**: Use semantic tokens from `src/styles/theme-tokens.css` rather than literal `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values.
- **CSS Ownership & Ratchet**: Global stylesheets follow `theme-tokens.css` -> `base.css` -> `features/*.css` -> `components/ui/ui.css` with single-file selector ownership. `scripts/audit-css-baseline.json` ratchets `!important` and literal colors downward only (never upward).
- **Overhaul Escape Hatch**: New or overhauled workspaces may opt into `*.module.css` or scoped `@layer` blocks to avoid global selector collisions while migrating page-by-page.
- **Visual Freedom**: Aesthetic direction, layout, and component styling may evolve freely as long as theme tokens, accessibility (`@axe-core/playwright`), and Playwright baselines are updated intentionally.

## 2. Overhaul Protocol
When making a major upgrade or replacing an existing workspace:
1. Write a short ADR under `docs/architecture/` defining scope, invariants preserved, and rollback path.
2. Put the new path behind a `FEATURE_FLAGS` entry in `src/config/featureCapabilities.js`.
3. Add or update unit tests, schema migration tests, and Lua golden fixtures before switching defaults.
4. Keep entry bundle budgets fast (`scripts/audit-bundle.mjs`); lazy-load new workspaces via `React.lazy()`.
5. Remove deprecated code after rollout and lower `scripts/audit-css-baseline.json` if `!important` or literal color counts dropped.

## 3. Verification Matrix
| Scope | Command(s) |
| --- | --- |
| Fast iteration | `npm run lint && npm run audit-css && npm run test:bar-runtime` |
| Standard PR / release gate | `npm run verify` (lint, unit tests, build, bundle, CSS, game-data, parameters, unitpics) |
| Browser workflows & visuals | `npm run test:e2e` |
| Intentional visual overhaul | Run `workflow_dispatch` with `update_e2e_snapshots: true` or local `npm run test:e2e:update` |

## 4. Reference Docs
- [EDITOR_ARCHITECTURE_AND_GUIDELINES.md](../EDITOR_ARCHITECTURE_AND_GUIDELINES.md)
- [src/styles/README.md](../src/styles/README.md)
- [docs/architecture/adr-001-central-project-store.md](../docs/architecture/adr-001-central-project-store.md)
- [docs/architecture/adr-002-focused-controller-hooks.md](../docs/architecture/adr-002-focused-controller-hooks.md)
- [docs/architecture/adr-003-canonical-weapon-parameter-catalog.md](../docs/architecture/adr-003-canonical-weapon-parameter-catalog.md)
- [docs/architecture/adr-004-tiered-rules-and-overhaul-workflow.md](../docs/architecture/adr-004-tiered-rules-and-overhaul-workflow.md)
