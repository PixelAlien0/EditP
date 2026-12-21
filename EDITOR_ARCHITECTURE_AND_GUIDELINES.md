# BAR EditP Architecture & Development Guidelines

> **Canonical Rule Set**: See [.agents/AGENTS.md](.agents/AGENTS.md) for the tiered rule model (Hard Invariants, Architecture Boundaries, UI Conventions), Overhaul Protocol, and Verification Matrix.
> **CSS Ownership Details**: See [src/styles/README.md](src/styles/README.md).

---

## 1. Visual System & Tokens

- Light and dark themes share one component layer driven by semantic tokens in `src/styles/theme-tokens.css` (surfaces, text, borders, accents, spacing, typography, radii, shadows, motion, control sizes).
- Avoid literal `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` values outside `theme-tokens.css`. `npm run audit-css` enforces a per-file downward-only ratchet via `scripts/audit-css-baseline.json`.
- Target desktop viewports (1024px+) using flexible layout bounds and semantic spacing steps rather than hard-coded offsets.

---

## 2. CSS Cascade & Overhaul Lane

Cascade order in `src/main.jsx`:
1. `src/styles/theme-tokens.css` — semantic design tokens.
2. `src/styles/base.css` — resets, canvas sizing, and scrollbar foundations.
3. `src/styles/features/*.css` — feature-owned layout and presentation.
4. `src/components/ui/ui.css` — reusable interactive controls (loads last).

Ownership rules:
- Every global selector has **one** canonical owner file (`crossOwned: 0`).
- Do not add new `!important` declarations; the ratchet baseline in `scripts/audit-css-baseline.json` only moves downward.
- New or overhauled workspaces may use `*.module.css` or scoped `@layer` blocks to migrate incrementally without colliding with legacy global selectors.
- Run `npm run audit-css` to verify ownership, byte budget, `!important` ratchet, and literal color ratchet. Run `npm run consolidate-css` after major cleanups.

---

## 3. Component, State & Data Architecture

- **Composition Root**: `src/App.jsx` coordinates workspaces and lazy-loaded routes; persistent state lives in `src/state/useProjectStore.js` (ADR-001) and domain workflows live in `src/controllers/` (ADR-002).
- **Feature Flags**: Runtime rollouts are centralized in `FEATURE_FLAGS` inside `src/config/featureCapabilities.js` with explicit lifecycle metadata.
- **Canonical Weapon Schema**: `src/config/weaponParameters.js` (ADR-003) defines UI metadata, Lua paths, value typing, and compatibility aliases.
- **Data Persistence & Lua Export**: Project schema (`src/project/projectDocument.js`), LocalStorage serialization, checkpoints, and compiled Lua output (`src/hooks/useCompiledProjectOutputs.js`, `src/utils/tweakSerializer.js`, `src/utils/luaCompaction.js`) are Tier 1 invariants. Changes require migration and runtime harness tests.
- **Pinned BAR Snapshot**: `src/data/` holds validated upstream BAR data refreshed offline via `npm run sync-*` scripts.

---

## 4. Performance & Code Splitting

- Keep unit library filtering/search responsive with memoization (`useMemo`, `useCallback`, `React.memo`) and localized input state.
- Route pages and heavy dialogs use `React.lazy()` to preserve fast initial load (`entryJs` / `entryGzip` limits in `scripts/audit-bundle.mjs`).

---

## 5. Verification Checklist

1. `npm run lint` — `oxlint` correctness & React hooks checks.
2. `npm run audit-css` — ownership, byte budget, `!important` and literal color ratchets.
3. `npm run test:bar-runtime` — BAR Lua/runtime contract checks.
4. `npm run verify` — full gate (lint, unit tests, build, bundle, CSS, game-data, parameters, unitpics).
5. `npm run test:e2e` — Playwright workflow, accessibility, and visual regression checks.
