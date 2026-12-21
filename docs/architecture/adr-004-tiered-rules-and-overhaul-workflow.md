# ADR-004: Tiered rules, downward ratchets, and overhaul workflow

## Status

Accepted

## Context

Repository rules previously lived across overlapping docs (`.agents/AGENTS.md`
with a machine-specific absolute link and `EDITOR_ARCHITECTURE_AND_GUIDELINES.md`
still citing removed `src/index.css` / `dark-mode.css` files). Meanwhile,
enforcement relied on coarse static ceilings (150 `!important` when actual usage
was 34) and minimal lint rules (2 configured rules in `.oxlintrc.json`), while
feature flags lived inline in `src/App.jsx`.

As the editor prepares for larger upgrades and workspace overhauls, rules need
to be *stronger* around core invariants while *more flexible* for UI and
architectural migration.

## Decision

1. **Tiered rules in `.agents/AGENTS.md`**: Separate **Hard Invariants**
   (schema, `transactProject`, clone roots, BAR Lua parity, untrusted-input
   safety), **Architecture Boundaries** (change via ADR), and **UI & Style
   Conventions** (freely overhaulable within token/a11y/snapshot guardrails).
2. **Downward-only CSS ratchet**: Replace the static 150 `!important` ceiling
   in `scripts/audit-css.mjs` with `scripts/audit-css-baseline.json`, locking
   current `!important` (34) and per-file literal colors so regressions fail
   immediately while existing legacy files do not block unrelated work.
3. **Incremental CSS overhaul lane**: Global stylesheets retain strict
   single-file ownership (`crossOwned: 0`), while new or overhauled workspaces
   may adopt `*.module.css` or scoped `@layer` blocks.
4. **Centralized feature flags**: Move runtime feature flags from inline
   constants in `src/App.jsx` into `FEATURE_FLAGS` in
   `src/config/featureCapabilities.js` with explicit lifecycle states.
5. **Tighter correctness linting**: Expand `.oxlintrc.json` with high-signal
   correctness and hook rules without adding formatting churn.
6. **CI fast-fail and visual snapshot lane**: Run `npm run test:bar-runtime` as
   an explicit named step before `npm run verify`, and provide a manual
   `workflow_dispatch` option to regenerate and upload Playwright screenshots.

## Consequences

- Agents and contributors share one accurate rule source with relative links.
- Core data, undo/redo, and Lua invariants stay protected during major UI or
  controller overhauls.
- Legacy CSS debt cannot grow silently, and can be paid down incrementally.
- New workspaces can ship safely behind `FEATURE_FLAGS` and migrate smoothly.
