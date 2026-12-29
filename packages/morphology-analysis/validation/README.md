# Validation

Compares this package with two Python libraries, NeuroM and NAVis, using their own
functions. The results are on the
[Validation](https://mapmanager.github.io/neuromorpho-viewer/docs/validation/) page.

| Script | What it does |
|---|---|
| `compare.py` | Downloads missing papers, measures every cell three ways, saves each pair of values and prints a summary |
| `plot.py` | Draws the saved values. Changing a plot needs no new comparison |

## Set up

You need Node 22 and [uv](https://docs.astral.sh/uv/). `uv run` reads the Python
packages listed at the top of each script and installs them in a separate environment
the first time, so there is nothing else to install.

Run every command from the top folder of the repository. Build the package first, and
again whenever its TypeScript changes:

```sh
npm ci
npm run build --prefix packages/morphology-analysis
```

## The reference papers

With no `--pmid`, both scripts use the three papers in `REFERENCE_PAPERS`, near the top
of `compare.py`: `39576005`, `32463356` and `25980955`. They are the ones in the docs.

A quick draft, about 40 cells from each paper, in about 30 seconds:

```sh
uv run packages/morphology-analysis/validation/compare.py --draft
uv run packages/morphology-analysis/validation/plot.py --draft
```

All 742 cells, in about 70 seconds. This `plot.py` replaces the figures in the docs:

```sh
uv run packages/morphology-analysis/validation/compare.py
uv run packages/morphology-analysis/validation/plot.py
```

## Any other paper

Give both scripts the PMID of a paper on NeuroMorpho.Org. Everything stays in `tmp/`,
and the docs are not touched:

```sh
uv run packages/morphology-analysis/validation/compare.py --pmid 31905212
uv run packages/morphology-analysis/validation/plot.py --pmid 31905212
```

- Sholl spheres are 10 µm apart. Set `--sholl-step 5` for small cells such as microglia.
  NeuroM's Sholl function takes most of the time, and more spheres take longer.
- `--draft` works here too. It still downloads the whole paper.

## Where files go

Git ignores `tmp/`, so you can delete it at any time.

| Path | Holds |
|---|---|
| `tmp/nmo_<PMID>/` | The paper's SWC files, downloaded once |
| `tmp/validation/reference/` | `draft.csv`, `full.csv` and the draft figures (`draft-….png`) for the reference papers |
| `tmp/validation/pmid_<PMID>/` | The same for another paper, and its full figures (`full-….png`) |
| `docs/images/validation-….png` | The full reference figures |

## Reading the output

The summary counts the values that differ, and how many of those have a known reason.
Three are known: NAVis does not count a fork at the first point of a tree, NeuroM averages
in a branch of length 0 there, and both libraries miss a segment that crosses a sphere twice.

Any other difference, or a cell that could not be compared, is listed at the end and
the script exits with an error. The values are saved first, so you can still plot them.
This means "look at this cell", not that something is wrong. For example, in PMID
`31905212` one point lies 0.000004 µm outside a sphere. NeuroM's rounding puts it on
the sphere, and it counts two extra crossings.

A line starting with `Check` names a cell reaching far beyond the others in its paper,
often an error in the file. The cell is still compared.
