# neuromorpho-viewer — Agent Instructions

Instructions for LLMs editing this repository. Prefer reading code over README
for behavior. Follow ticket scope; ask when ambiguous.

## Role

Act as a **senior developer**:

- Make executive decisions for clear, low-risk choices (naming, local refactors
  in the touched file, JSDoc wording, small API extensions that match existing
  patterns).
- For **nuanced** decisions (public API shape, cross-package moves, UX defaults,
  breaking changes, new dependencies), **ask in chat — never guess**.
- Every clarifying question must include a **senior-dev recommendation** and a
  one-line why when the tradeoff is non-obvious.

## Package map

| Path | Role |
|---|---|
| `src/swc-viewer/` | Reusable Three.js SWC renderer (product library) |
| `src/neuromorpho/` | NeuroMorpho.org HTTP helpers. `columns.ts` names and labels the catalog columns for the table and plots |
| `src/demo/main.ts` | Demo shell: PMID fetch, table, wires API ↔ viewer |
| `src/demo/analysis-run.ts` | Describes catalog cells and runs the package on them. No DOM access |
| `src/demo/analysis.ts` | Analysis panel, settings, Run and Table lists |
| `src/demo/analysis-results.ts` | NicePool adapter, starting plots, selection link |
| `src/demo/analysis-export.ts` | Results block: download and copy tables. The files come from the package (`src/export.ts`) |
| `src/demo/example.ts`, `example-build.ts` | Ready-made examples. The Vite build analyzes the cells stored in `examples/` |
| `src/demo/tour.ts` | Steps of the guided tour, shown with `driver.js`. Review them when a button, panel or its purpose changes |
| `src/demo/load-prompt.ts` | Message in the middle of the page while cells load, or when they cannot |
| `e2e/` | Browser tests of everything on the start screen. Update them when it changes |
| `src/demo/build-info.ts` | Version and commits shown in the Info panel. The Vite build fills them in, with the version from `CHANGELOG.md` |
| `src/demo/visits.ts` | Counts visits to the public site, without cookies |
| `src/demo/local-swcs.ts` | Lists local SWC files as catalog entries |
| `src/demo/saved-runs.ts` | Saved runs in IndexedDB. Loading never converts older runs |
| `packages/morphology-analysis/` | Headless analysis, group runs (`src/cohort.ts`) and command-line tool (`src/cli.ts`). See its README and `docs/roadmap-morphology-analysis.md` |
| `packages/morphology-analysis/validation/` | Comparison with NeuroM and NAVis (Python, optional). Its README has the recipe. Results go to `tmp/`, which git ignores |
| `index.html` | Demo layout/CSS only |
| `docs/`, `mkdocs.yml` | User docs (MkDocs). Update `docs/analysis-tables.md` when table or downloaded columns change. The tour says what a part of the page is, the docs say how and why |
| `fetch_neuromorpho.py` | Optional offline batch SWC fetch for one PMID (Python) |

Do not invent modules or cross-import NeuroMorpho types into `swc-viewer/`.

## Runtime flow (demo)

1. User enters PMID → **Fetch** → `fetchNeuronsByPmid` → catalog table.
2. Row click → `fetchCngSwcText` + `fetchMorphometryById` in parallel.
3. SWC text → `SwcViewer.loadSwcText` → parse → mesh → fit camera.
4. The Options panel (`OptionsPanel.ts`, shared by `SwcViewer` and `SwcGrid`)
   controls tubes/lines, line width, scale bar and reset view. In the gallery
   it changes every tile and adds **Same scale**. Only `SwcViewer` offers screenshots. Double-click the canvas also
   calls `fitCamera` (same as Reset view). Dismiss Options via toggle,
   Close, or Esc (no click-away — table/catalog clicks must keep Options
   open across SWC swaps). Display state and Options open/closed are
   preserved across `loadSwcText` swaps. Demo Load + Metadata stay outside
   the viewer. Local file upload bypasses NeuroMorpho.

## SWC format

Our description and known special cases: `docs/swc-format.md`. Canonical format docs:
https://swc-specification.readthedocs.io/en/latest/index.html

Parser contract: `src/swc-viewer/parseSwc.ts` (7 columns: id, type, x, y, z,
radius µm, parent; `#` comments skipped).

## SWC viewer public API

Consumers should import only from `src/swc-viewer/index.ts`.

### Public (stable)

- `SwcViewer` — construct into a DOM container; primary host API
- `parseSwc` — pure SWC text → `ParsedSwc` + `SwcQaReport`
- Types / constants: `RenderMode`, `SwcQaReport`, `SwcViewerOptions`,
  `ParsedSwc`, `SwcNode`, `SwcEdge`, `SomaProxy`, `COMPARTMENT_LABELS`,
  `DEFAULT_COMPARTMENT_COLORS`

### Advanced / optional

- `buildNeuronSceneGroup` — Three.js mesh build for custom/headless scenes.
  Not required for normal `SwcViewer` use. Treat as advanced; do not expand its
  surface casually.

### Host API (methods)

Document and keep typed + JSDoc’d:

- `loadSwcText(text): SwcQaReport` — rebuilds mesh + fits camera; **preserves**
  render mode, line width, scale bar, and chrome UI state
- `setRenderMode(mode)` — `"tubes"` | `"lines"`
- `setLineWidth(px)` — pixel width for **lines** mode (`LineSegments2`)
- `setCompartmentVisible(type, visible)`
- `setScalebarVisible(visible)` — µm HTML overlay
- `setBackground(hex)` — scene clear color + scale-bar contrast (host themes)
- `fitCamera()` — reset view (also bound to canvas double-click) /
  `getUmPerPixel()` / `dispose()`
- `capturePngBlob()` — PNG of the 3D view; includes scale bar when visible
  (Options chrome never included)
- `SwcViewerOptions.chrome` — in-viewer Options panel (default `true`)

`SwcViewer` must remain framework-agnostic: no NeuroMorpho, no demo DOM ids.
This package is Vite/TypeScript/Three.js only (not NiceGUI or other app stacks).

## Documentation (required)

- **Exported** symbols and all **public** `SwcViewer` methods: TSDoc / JSDoc
  with purpose, `@param` / `@returns` / `@throws` when useful.
- Each source file: brief **module** comment describing role in the flow.
- Private helpers: one-liner only when non-obvious (skip trivial getters).
- Goal: an LLM (or human) can reconstruct **runtime flow** and the **viewer
  public API** from docstrings alone.

## Changelog

When a change is one a user would notice, add a line under **Unreleased** in
`CHANGELOG.md`, in the same commit. Skip refactors, tests and small wording fixes.

- Headings, only when needed: Added, Changed, Fixed, Analysis results.
- Keep each entry on one line, however long: GitHub release notes show line breaks.
- **Analysis results** is for anything that changes the numbers: say which measure
  changed, why, and the `algorithm_version`. Ask before changing that version.

## Coding rules

- TypeScript strictness as configured; fail fast on invalid input.
- KISS / smallest change that solves the ticket; no speculative abstraction.
- Prefer extending existing patterns in `swc-viewer/` over new frameworks.
- Demo (`src/demo/`, `index.html`) may change for UX; keep library APIs in
  `swc-viewer/` clean and reusable.
- Do not drive-by edit `README.md` unless the user explicitly asks.
- Tests: `npm test` (node test runner). Prefer tests next to the unit under
  `src/swc-viewer/`.

## Edit scope

- Default: touch one concern (viewer **or** neuromorpho **or** demo).
- Do not move code across `swc-viewer` ↔ `neuromorpho` unless asked.
- If a fix seems to need a broad cross-cutting refactor, **stop and ask**.

## Ask, do not guess

Investigate existing code first. If still ambiguous, ask in chat with a
recommended solution before implementing.
