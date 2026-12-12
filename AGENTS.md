# Project Instructions — Maera

- **Architecture:** Declarative IoT dashboard framework (`1 file .maera = 1 dashboard`)[cite: 5, 6].
- **Monorepo:** npm workspaces (`@maera-js/core`, `@maera-js/ui`, `@maera-js/router`, `@maera-js/cli`)[cite: 3]. Build order MUST be `core` -> `ui` -> `router` -> `cli` (`npm run build`).
- **Core (`@maera-js/core`):** Pure TypeScript, zero DOM dependencies (`window`/`document`)[cite: 5, 6]. Custom line-number tracker in `packages/core/src/lines.ts`[cite: 3, 5].
- **Conditions (`state:` & `steps:`):** Supported on all 7 widget types (`stat`, `gauge`, `chart`, `status`, `text`, `switch`, `slider`). Cannot be combined on the same widget. `at` is inclusive (`value >= at`), order-independent, and one step without `at` acts as fallback. For numeric `state`, a value equal to `threshold` uses `equal` (or `above` if `equal` is omitted).
- **UI (`@maera-js/ui`):** DOM/SVG renderer with 12-column grid and theme customization via `--m-*` CSS variables[cite: 5].
- **Verification Gate:** Always run `npm run build`, `npm test`, `npm run typecheck`, `npm run check:example`, and `npm run check:versions` before committing.
- **Release:** Publish npm berurutan `core` -> `ui` -> `router` -> `cli`; ikuti `RELEASING.md`.