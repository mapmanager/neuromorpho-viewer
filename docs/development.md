# Development

For anyone who wants to run or change the code. The viewer is a static site written
in TypeScript, with [Three.js](https://threejs.org/) for 3D. It has no server.

## You need

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 22 or newer
- [uv](https://docs.astral.sh/uv/), only for the docs and Python tools

## Get the code

```bash
git clone https://github.com/mapmanager/neuromorpho-viewer.git
cd neuromorpho-viewer
npm ci
```

## Run the viewer

```bash
npm run dev
```

Open the address it prints. The page reloads when you save a change.

### Turn on the plots

Plots come from NicePool, which lives in a separate repository. Without it,
everything else works. Clone it **beside** this one, and build it once:

```bash
cd ..
git clone https://github.com/mapmanager/mapmanager-web-components.git
cd mapmanager-web-components
npm ci
npm run build:element --workspace @mapmanager/nicepool
```

Then restart `npm run dev`. To keep the clone somewhere else, set `NICEPOOL_ROOT` to
its path.

## Test

```bash
npm test
npx tsc --noEmit
npm run build
```

The first command runs the unit tests, the second checks types, and the third builds
the site into `dist/`. The tests use small made-up cells with known answers. One of
them checks that [Analysis tables](analysis-tables.md) lists every column.

## Where things are

| Path | What it holds |
|---|---|
| `index.html` | Page layout and styles. |
| `src/demo/` | The app: catalog, gallery, analysis panel, plots and saved runs. |
| `src/swc-viewer/` | Reusable 3D viewer and gallery. |
| `src/neuromorpho/` | Requests to NeuroMorpho.Org. |
| `packages/morphology-analysis/` | The analysis, which also runs without a browser. |
| `examples/` | Stored cells for the example. The build analyzes them. See its [README](https://github.com/mapmanager/neuromorpho-viewer/tree/main/examples) for credit and how to update them. |
| `docs/`, `mkdocs.yml` | This site. |

The analysis has its own
[README](https://github.com/mapmanager/neuromorpho-viewer/tree/main/packages/morphology-analysis)
describing how to use it from other code.

## Notes on NeuroMorpho.Org

- Its website calls the paper filter `pmid`, but its API calls the field
  `reference_pmid`.
- Use the journal article's PMID, not the preprint's. For the example paper that is
  `39576005`, not `39149491`.
- The example paper's recordings are on DANDI as
  [001261](https://dandiarchive.org/dandiset/001261). The viewer does not link them
  to the cells.

## Compare with Python

One small script checks the TypeScript results against an independent calculation in
Python. It recalculates the Per cell table with NumPy and SciPy, and prints the
largest difference in each column.

It is `packages/morphology-analysis/compare_with_scipy.py`. First download some
cells, then run it on their folder:

```bash
uv run fetch_neuromorpho.py
uv run packages/morphology-analysis/compare_with_scipy.py nmo_39576005
```

The first command downloads the 136 cells of PMID `39576005` into `nmo_39576005/`.
On those cells every compared column agrees to within rounding error. The comparison
covers each [compartment](analysis-tables.md#compartments) as well as the whole cell.
It is a check, not part of the build, and does not yet cover the other four tables.

A second check runs all the radial, tip and angle analyses on the same cells and
tests them against known totals:

```bash
npm run build --prefix packages/morphology-analysis
npm run verify:rolemage --prefix packages/morphology-analysis -- "$PWD/nmo_39576005"
```

## Work on these docs

```bash
uvx --with-requirements requirements-docs.txt mkdocs serve
```

Open `http://127.0.0.1:8000/neuromorpho-viewer/docs/`. Pages are Markdown files in
`docs/`, and the menu is in `mkdocs.yml`. To catch broken links before you commit:

```bash
uvx --with-requirements requirements-docs.txt mkdocs build --strict
```

MkDocs prints a notice about its future version 2.0. It does not affect this site,
because `requirements-docs.txt` fixes the versions.

## Publishing

`.github/workflows/pages.yml` tests and builds the viewer and docs for every pull
request. When a change reaches `main`, it also publishes both.
