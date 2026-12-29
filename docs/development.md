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

A browser test clicks everything on the start screen of the finished site, with
NeuroMorpho.Org simulated as working, slow and down. It needs Chromium once:

```bash
npx playwright install chromium
```

Then build the site and [the docs](#work-on-these-docs), and run it:

```bash
npm run test:browser
```

The site is published only when this test passes.

## Where things are

| Path | What it holds |
|---|---|
| `index.html` | Page layout and styles. |
| `src/demo/` | The app: catalog, gallery, analysis panel, plots and saved runs. |
| `src/swc-viewer/` | Reusable 3D viewer and gallery. |
| `src/neuromorpho/` | Requests to NeuroMorpho.Org, and to PubMed for a paper's title. |
| `packages/morphology-analysis/` | The analysis, which also runs without a browser. |
| `examples/` | Stored cells for the examples. The build analyzes them. See its [README](https://github.com/mapmanager/neuromorpho-viewer/tree/main/examples) for credit and how to update them. |
| `docs/`, `mkdocs.yml` | This site. |

The analysis has its own
[README](https://github.com/mapmanager/neuromorpho-viewer/tree/main/packages/morphology-analysis)
describing how to use it from other code.

## Notes on NeuroMorpho.Org

- Its website calls the paper filter `pmid`, but its API calls the field
  `reference_pmid`.
- Use the journal article's PMID, not the preprint's. For Luo et al., 2024, that is
  `39576005`, not `39149491`.
- The recordings of that paper are on DANDI as
  [001261](https://dandiarchive.org/dandiset/001261). The viewer does not link them
  to the cells.

## Analyze a folder without the viewer

A small command-line tool measures every SWC file in a folder and its subfolders. It
gives the same results as the viewer, as CSV files for Python, R or a spreadsheet.
Build it once, then run it:

```bash
npm run build --prefix packages/morphology-analysis
node packages/morphology-analysis/dist/cli.js my-cells --out results
```

| File | What it holds |
|---|---|
| `cell_morphology.csv`, `sholl_crossings.csv`, `radial_cable_length.csv`, `terminal_path_lengths.csv`, `bifurcation_angles.csv` | The five [analysis tables](analysis-tables.md). `cell_id` is the file's path inside the folder. |
| `files.csv` | One row per file: how it writes its soma, its warnings, or why it was skipped. |
| `settings.json` | The settings and algorithm version used. |

`--radial-step` and `--soma-zone` change the [settings](algorithms.md#the-soma), in µm.
Running it again replaces the files in the results folder.

To download a paper's cells from NeuroMorpho.Org into `tmp/nmo_<PMID>/`:

```bash
uv run fetch_neuromorpho.py 32463356
```

## Compare with Python

Optional scripts check the TypeScript results against Python. None is part of the
build, so rerun them when an analysis changes. Build the package first:

```bash
npm run build --prefix packages/morphology-analysis
```

**NeuroM and NAVis.** Compares 13 measurements with each library's own functions and
redraws the figures in [Validation](validation.md). Missing cells are downloaded, and it
takes about a minute. Add `--draft` to both commands for a quick look at fewer cells:

```bash
uv run packages/morphology-analysis/validation/compare.py
uv run packages/morphology-analysis/validation/plot.py
```

To check a different paper, give its PMID. The values and figures go to
`tmp/validation/pmid_<PMID>/`:

```bash
uv run packages/morphology-analysis/validation/compare.py --pmid 31905212
uv run packages/morphology-analysis/validation/plot.py --pmid 31905212
```

The [validation README](https://github.com/mapmanager/neuromorpho-viewer/blob/main/packages/morphology-analysis/validation/README.md)
covers every option and how to read the output.

**SciPy.** Recalculates the Per cell table, including the hulls and each
[compartment](analysis-tables.md#compartments), and prints the largest difference in
each column:

```bash
uv run packages/morphology-analysis/compare_with_scipy.py tmp/nmo_39576005
```

A third check, in JavaScript, runs the radial, tip and angle analyses on the cells
of Luo et al., 2024, and tests them against known totals:

```bash
npm run verify:rolemage --prefix packages/morphology-analysis -- "$PWD/tmp/nmo_39576005"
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

The build also makes a service worker, which stores the viewer in each visitor's browser
for offline use. After publishing, the start screen shows the old version for a few seconds,
then reloads as the new one. It waits while any tab has cells open, so a link that opens
cells can keep showing the old version. The code is in `src/demo/offline.ts`.
`npm run dev` does not use it.
