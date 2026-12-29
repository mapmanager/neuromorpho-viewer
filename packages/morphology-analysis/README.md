# Morphology analysis

Headless TypeScript analysis for a rooted SWC tracing. Its one runtime
dependency is Three.js, used to find convex hull faces. Build from this checkout after installing the viewer's
development dependencies.

```sh
npm ci
npm run build --prefix packages/morphology-analysis
npm test --prefix packages/morphology-analysis
npm run verify:rolemage --prefix packages/morphology-analysis -- /path/to/rolemage-swcs
```

`verify:rolemage` expects the 136 standardized files for PMID 39576005 in one
directory. The verifier resolves the built package through its public export.
See the [roadmap](../../docs/roadmap-morphology-analysis.md) for download
details, comparison conventions and planned metric coverage.

Two optional checks compare the results with Python, outside the build.
[`validation/`](validation/README.md) compares eight measurements with NeuroM and NAVis,
for the reference papers or any other PMID. `compare_with_scipy.py` recalculates the
per-cell table, including the hulls:

```sh
uv run packages/morphology-analysis/compare_with_scipy.py /path/to/swcs
```

## Command line

Measure a folder of SWC files, including subfolders, and write one CSV file per
table. Build the package first:

```sh
node packages/morphology-analysis/dist/cli.js /path/to/swcs --out results
```

`--radial-step` and `--soma-zone` set the two settings, in µm. `files.csv` lists
each file's soma, warnings, or why it was skipped, and `settings.json` keeps the
settings and algorithm version. The CSV files leave out `row_id`.

## Public API

Import from `@mapmanager/morphology-analysis` when the package is installed,
or use the built `dist/index.js` from a local checkout. Parse SWC text once.
The host supplies a stable cell ID, preferably a NeuroMorpho ID or a unique
local-file identity.

```ts
import {
  parseSwc, checkSwc, cellMorphology, shollCrossings, radialCableLength,
  terminalPathLengths, bifurcationAngles, resolveRadialGrid, parameterSchemas,
} from "@mapmanager/morphology-analysis";

const tree = parseSwc(swcText);
const { somaKind, warnings } = checkSwc(tree);
const cell = cellMorphology(tree, cellId, { somaZoneUm: 5 });
const sholl = shollCrossings(tree, cellId, { radiiUm: [10, 20, 30] });
const cable = radialCableLength(tree, cellId, { shellEdgesUm: [0, 10, 20, 30] });
const tips = terminalPathLengths(tree, cellId);
const forks = bifurcationAngles(tree, cellId, { somaZoneUm: 5 });
const editableShollInputs = parameterSchemas.sholl_crossings;
```

To measure a group, pass the text of every file to `analyzeCohort(inputs, settings)`.
It skips and reports unreadable files, shares one radial grid across cells, and
measures each compartment. `cohortFiles` turns the result into CSV files.
The command-line tool and the viewer use both.

Each table carries its column descriptions and presentation hints, row grain,
stable row IDs, effective parameters, parameter schema version, and algorithm
version. Parameter metadata describes control types, bounds, optional values
and defaults. Validation rejects unknown keys and invalid settings.
Pass `centerUm` when a different anatomical center is intended.
Without explicit radii, radial grids use `radialStepUm` (10 µm). To compare
cells, get shared radii from `resolveRadialGrid(trees, options)`.
Every analysis takes `compartmentCodes`, a list of SWC types measured as if the
other neurites were absent. `[2]` is the axon and `[3, 4]` all dendrites. Omit it
for all neurites. Each row names its group in `compartment`. Use one call per group,
and `cohortCompartments(trees)` to list the groups worth measuring in a cohort.

`cellMorphology` returns one row per cell with branching counts, cable length,
process area, convex hull measurements, extents and root angles. A primary process leaves the soma, or
another compartment when only one is measured. Each
fork adds one order, so second-order processes come after two forks. A fork into
three or more counts as one branch point. Branch length and tortuosity are means over
the cable between forks. Partition asymmetry follows Van Pelt et al. (1992), from tips
at two-way forks only. The hull covers every neurite sample
plus the soma center. 3D hull values are null for a flat tracing. Process area is
null when every radius is zero. Centripetal bias is the 24-bin fit of the TREES Toolbox.

Sholl uses a 1e-9 µm boundary tolerance and
identifies shared crossings by SWC node ID. Coincident samples preserve their
original identities. Zero-length edges contribute no cable or interior
crossings. An undefined angle is a null cell with a node diagnostic.

## How the soma is handled

SWC files write the soma in different ways. The same rules apply to every
measurement, and each table records what was used.

| File | Soma center | Where processes start |
|---|---|---|
| Has type-1 samples | Mean of the type-1 samples | First neurite sample attached to a type-1 sample |
| No type-1 samples | Tracing root | First sample beyond the soma zone (`somaZoneUm`, 5 µm) |

- Type-1 samples always win. The soma zone is ignored when there are any.
- NeuroMorpho.Org often writes a soma as three samples: a center, and two more
  one radius away on opposite sides. This gives the same results as one sample.
- The line from a type-1 sample to a neurite is not traced cable. Cable length,
  Sholl and terminal paths leave it out, so totals can be slightly below
  NeuroMorpho.Org's. Without type-1 samples, edges from the root are kept.
- Forks inside the soma zone are left out of branch points and bifurcation
  angles. `soma_zone_fork_count` reports how many.
- A `somaZoneUm` of 0 turns the zone off. The root is then an ordinary sample,
  so the tracing counts as one process and a root fork is a branch point.

`checkSwc` reports how a file writes its soma and warns about distant processes,
separate soma groups, a root outside the soma, missing neurites, flat tracings,
zero-length segments, zero radii and one radius repeated on most samples. Warnings never change the data.

## Saving results

Persist the full JSON result envelope to keep effective settings with the
rows. CSV alone holds the observation table and needs companion metadata for
reproducibility. A plot host should project the schema and rows into its own
plotting contract and use `row_id` for selection.
