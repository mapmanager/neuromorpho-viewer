# NeuroMorpho Viewer handoff

## Start here

Repository: [mapmanager/neuromorpho-viewer](https://github.com/mapmanager/neuromorpho-viewer).
Mac checkout: `~/Sites/cs_project/neuromorpho-viewer`.
Handoff branch: `codex/morphology-analysis`.
Gallery PR [#1](https://github.com/mapmanager/neuromorpho-viewer/pull/1) was
merged into `main` at `ed5491d`. The gallery PR's tested head was `0301716`.
This branch was created from the merge and adds the headless engine, its
tests, the [scientific roadmap](docs/roadmap-morphology-analysis.md), and this
handoff. Read [AGENTS.md](AGENTS.md) before changing the repository. Use the
checked-out code for current behavior and the roadmap for scientific
definitions and recorded verification. This document covers the decisions and
findings needed to resume the project.

**First prompt in the local Mac Codex project**

> Examine the merged viewer and suggest a simple GUI layout for editable
> analysis parameters and NicePool pooled plots. Keep the catalog visible
> and preserve the single viewer and gallery workflow. No edits yet.
> Ask, do not guess.

Start the Mac chat in Codex under the existing local project, using the
checkout above. Confirm branch, status, and the files on disk. The first
deliverable is a GUI proposal in chat. Implementation awaits agreement on
the layout and interaction. The intended later implementation is to wire
in the engine, use schemas for editable parameters, and use NicePool for
plots from one local SWC, a local folder, or a NeuroMorpho PMID. Verify the
combined workflow with Rolemage.

## Current viewer

The merged app is a static Vite/TypeScript app with Three.js rendering.
`src/demo/main.ts` owns app state and `index.html` owns the demo layout.
`src/neuromorpho/api.ts` contains archive access.
`src/swc-viewer/` provides the single viewer and reusable shared-renderer
grid. Inspect these entry points and the implementation before proposing
placement of new controls.

PR #1 added the paginated PMID catalog and progressive gallery with pause,
resume, and retry. The catalog stays visible across single and gallery
views. Both modes share the selected neuron and metadata and default to
2 px lines. Gallery tiles have independent cameras and display settings.
Selecting one tile keeps the others visible. Preserve the gallery state
across mode changes, including while files load. The PR recorded local Mac
build and test results, plus browser checks with PMID `39576005` (136 cells)
and `25980955` (592 cells). These are gallery checks. Browser integration
with the morphology engine and NicePool is pending.

## Scientific background and reference dataset

SWC is a seven-column text format, with sample ID, type, X/Y/Z, radius,
and parent ID. A valid single reconstruction is a rooted tree embedded in
3D. Parent links define paths and branching. Coordinates define distances
and angles. The SWC type is an annotation, while topology determines
whether a sample is a root, branch point, or tip.
[SWC specification](https://swc-specification.readthedocs.io/en/latest/swc.html)

Sholl analysis counts centerline crossings of concentric spheres. The radial
cable profile sums how much cable lies between successive sphere boundaries.
Terminal path length follows the arbor to each tip. Bifurcation angles
describe the opening between daughter branches close to a fork or across its
outgoing sections. Two cells with similar Sholl profiles can have different
amounts of cable per shell, terminal path lengths, or branching geometry.

The first real dataset is the Rolemage archive for journal PMID **39576005**,
a mouse–macaque study of the proximal arbors of BLA-projecting basal
forebrain neurons. The paper used Imaris to measure 3D Sholl intersections
every 10 µm from the filament starting point. To reproduce the published
curve, reconcile the plotted cell subset, origin convention, and tracing
extent with the export. A cohort analysis of the 136 archived files is a
separate scientific result.
[Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC11583843/)

The audit covered all 136 standardized files (76 mouse, 60 labeled monkey by
the catalog), 383,089 samples, 1,502 tips, and 1,366 binary forks including
110 root forks. Every node is type 6, **unspecified neurite**. Each tracing
has one root, node 1 at (0,0,0), and the metadata says “Neurites, No Soma.”
NeuroM 3.2.11 with MorphIO 3.5.1 interpreted all files as soma-free. The
110 two-daughter roots have a one-point section in MorphIO, and daughter
sections begin at that root point. The root edges are real traced cable.
Keep them. Label radial axes as distance from the **tracing root** for this
dataset. A root radius does not establish a soma. A type-labeled fixture
set is needed to demonstrate axon or dendrite filtering and section splits.

The Rolemage API metadata uses mixed case, but the working standardized
download path used lowercase `rolemage`. The headless package takes SWC
text. Any URL fallbacks belong in the host. Review the current gallery
fetch path before adding anything and reuse its fetching behavior. The
static deployment may encounter CORS behavior different from Vite's local
proxy.
[Catalog query](https://neuromorpho.org/api/neuron/select?q=reference_pmid%3A39576005&size=250) ·
[Example SWC](https://neuromorpho.org/dableFiles/rolemage/CNG%20version/cell057.CNG.swc)

## Software survey and choices

| Software | Relevant capabilities and limitations |
|---|---|
| [NeuroM](https://github.com/openbraininstitute/NeuroM/tree/v3.2.11/neurom/features) | Python reference for metric definitions and comparisons. Uses MorphIO for ingestion. BSD-3-Clause. The inspected Sholl code brackets each radius between endpoint distances with both endpoints inclusive. It misses an outside-to-outside chord with two crossings and can count incident edges separately at an on-sphere node. Terminal length sums upstream sections. Local and remote fork angles use outgoing section vectors in radians. |
| [MorphIO](https://morphio.readthedocs.io/en/latest/morphology.html) | Python/C++ file layer for SWC, Neurolucida ASC and morphology H5 v1. Read-only and mutable models, section and soma interpretation, and warnings. Useful for data QA and conversion. NeuroM already uses it. |
| [neuromorphopy](https://neuromorphopy.readthedocs.io/en/latest/) | NeuroMorpho.org query and download CLI/Python API with metadata export. Useful for assembling cohorts. The viewer already has PMID access and an offline fetch script. Direct support for a `reference_pmid` query in neuromorphopy was not verified. |
| [NAVis](https://navis-org.github.io/navis/stable/) | Python SWC/remote ingestion, morphometry, plotting and NBLAST. Its Sholl routine counts opposite-side endpoint pairs. The reported shell cable is approximate. NBLAST compares local orientation and spatial position and requires attention to alignment and sampling. |
| [MorphoPy](https://github.com/berenslab/MorphoPy) | Python Sholl profiles, descriptive morphometrics, density maps, and persistence descriptors for shape analysis and classification. |
| [Fiji SNT / PySNT](https://pysnt.readthedocs.io/en/latest/) | Existing tracing and Sholl workflow with a Python bridge to Java. Useful when matching a Fiji workflow. |
| [L-Measure](https://pmc.ncbi.nlm.nih.gov/articles/PMC4340709/) and [TMD](https://github.com/BlueBrain/TMD) | Independent morphometry reference and persistence barcodes for branching topology, respectively. The linked TMD repository is archived. |
| [treem](https://pypi.org/project/treem/) | Python SWC manipulation and explicit tree model. Found by searching for neuron and neurite trees as well as morphology. |
| [CATMAID Arbor.js](https://github.com/catmaid/CATMAID/blob/master/django/applications/catmaid/static/libs/catmaid/Arbor.js) | JavaScript precedent found by the tree search. Includes Sholl, Strahler, cable, and node-to-node distance. Its Sholl counts shells bracketed by endpoint distances and misses double crossings in one edge. The source is part of CATMAID. |
| [SharkViewer](https://github.com/JaneliaSciComp/SharkViewer) and [SCIGET NeuroMorph](https://microscopyapps.sciget.org/neuromorph/) | SharkViewer provides JavaScript SWC parsing and Three.js rendering. SCIGET demonstrates local browser Sholl from SWCs and folders. The survey did not verify a standalone documented analysis package from either project. |

The search found no documented standalone JS/TS package with the intended
breadth of analysis. That is a search finding, not a claim that none exists.
Use NeuroM as the feature inventory and pinned Python comparison. Implement
the released TypeScript definitions directly and document intentional
differences. Later inventory the individual metrics under topology and
counts, lengths and distances, geometry and angles, radius and taper,
area and volume, spatial shape and density, and radial profiles. Capture
formula, units, grain, options and reference version. Candidates after v1
include branch and Strahler order, partition asymmetry, tortuosity, and
taper. Defer persistence and pairwise shape analysis until there is a use case.

## Engine implementation and API

The agreed location is `packages/morphology-analysis/` inside the viewer
repo. This keeps local development simple while preserving a package
boundary. Revisit a separate repository when independent release,
ownership, licensing or a second consumer warrants it. The package has no
runtime dependencies and keeps browser I/O, rendering, archive requests,
parallel scheduling and plots in the host. It has its own TypeScript
configuration and package export. Current builds use the root checkout's
TypeScript dev dependency.

Read the [package API guide](packages/morphology-analysis/README.md).
`parseSwc` validates one connected rooted tree and preserves original
sample IDs, geometry, and raw type. The existing rendering parser has its
own tolerant QA and radius-clamping behavior. Feed the scientific engine
original SWC text and keep renderer behavior intact. Build the engine once
and import its public entry point. Keep deep imports out of the host.

| API | Rows and scientific behavior |
|---|---|
| `shollCrossings` | `sholl_crossings`, one row per radius and selected compartment. Exact segment–sphere crossings include double crossings, exclude tangencies and terminal-only contact, and count a shared SWC node once when incident selected cable occupies both sides. Boundary tolerance is 1e-9 µm. |
| `radialCableLength` | `radial_cable_length`, one row per shell and selected compartment. Clip edges to half-open radial shells and check conservation when shells span the arbor. |
| `terminalPathLengths` | `terminal_path_lengths`, one row per original tip. Rolemage paths start at the root and retain its outgoing edge. Type-1 soma cases start at the first non-soma point and exclude the soma attachment edge for this metric. |
| `bifurcationAngles` | `bifurcation_angles`, one row per binary fork. The local angle uses the first noncoincident point in each daughter section. The remote angle uses the section endpoints. Section boundaries include forks, tips, and type transitions. Root forks are included by default and identifiable. Undefined vectors yield null and diagnostics. Multifurcations are reported. |

Radial analysis defaults to the root coordinate and accepts an explicit XYZ
center. Filter radial edges by child type. Radial cable includes edges from
a soma onto a neurite. For terminal lengths, filter tips by type while
keeping their full upstream paths. For angles retain both daughter types.

Each result is a named, versioned rectangular table, with stable row/cell
IDs, row grain, column schema, diagnostics and the resolved analysis
parameters. Column metadata covers storage type, nullability, description,
units, axis label, category, categorical capability, and default GUI
visibility. Geometry is in µm and angles in radians.

The user calls these **analysis parameters**. Each analysis has its own
editable-key schema with type, description, units, constraints and defaults
where applicable. Runtime validation follows the same schema. The effective
inputs, resolved center and applicable conventions are saved alongside the
rows, so a future edit to a form cannot change the provenance of an older
result. Preserve the JSON result envelope on export. A CSV alone needs
companion settings metadata. Radius grids are currently explicit inputs.
A possible step/range editor is a GUI decision. A generated grid must be
visible or inspectable and saved as the exact effective grid.

## GUI design questions for the next chat

- Inspect the current layout first. Propose where controls, analysis status,
  the result-table selector, and plots should live while the catalog stays
  visible and single/gallery workflow remains available.
- Decide which cohort the Run action uses, especially when only part of a
  PMID gallery has loaded or files failed. Reuse the existing fetch state
  without a parallel download system. Decide how users see skipped or failed
  files and the parameters attached to the displayed result.
- Use [NicePool's data API](https://mapmanager.github.io/mapmanager-web-components/nicepool/data-and-selection-api/)
  and framework-neutral `<nice-pool>`. Its package is currently marked
  private in the [manifest](https://github.com/mapmanager/mapmanager-web-components/blob/main/packages/nicepool/package.json).
  Verify the supported way to consume a pinned custom-element build before
  selecting a dependency or changing the build setup.
- One thin adapter should project visible columns and the stable row ID into
  NicePool's schema. Add catalog or local collection metadata at the host
  boundary. Use rectangular scalar rows with null for missing values.
  NicePool uses `category` for selector grouping and `categorical` for
  eligible grouping/color columns. It has no dedicated description, units
  or visibility fields. `setData()` resets the workspace. For a compatible
  refresh, `replaceData()` preserves valid plot state and selection.
  A first version can populate one completed batch. A point selection can
  map back to a cell via the row ID. Histogram bin-to-row selection is not
  currently provided.
- Make the observation grain visible. A distribution across forks or tips
  gives a more branched cell more points. A species comparison with equal
  cell weights needs a declared per-cell summary. Plot Sholl against radius
  or compare the same radius across cells. Pool tables only when definitions
  and settings are compatible, accounting for per-cell resolved roots.
- Review responsiveness for large batches. Worker scheduling was proposed
  at the host boundary and can be decided with the GUI workflow. Keep the
  view/navigation responsive and preserve the existing gallery state.

The older discoverability proposal is still optional work: use “3D SWC
Neuron Morphology Viewer” in the README and HTML title, lead with links and
steps for opening a local SWC or using PMID `39576005`, and add a matching
GitHub About and HTML description. These changes were drafted in chat and
were outside the engine implementation. The two public entry paths are
useful even if the analysis panel ships later.

## Verification and local startup

The viewer loads the NicePool Custom Element on demand for a single-SWC Sholl
result. For local development, build the element in the sibling
`../mapmanager-web-components` checkout with
`npm run build:element --workspace @mapmanager/nicepool`, then start or
restart Vite in this repo. An alternate checkout can be selected with
`NICEPOOL_ROOT`. GitHub Pages checks out MWC `main` and builds the same
element during deployment.

From the root of the Mac checkout:

```sh
npm ci
npm test
npm run build
npm test --prefix packages/morphology-analysis
npm run build --prefix packages/morphology-analysis
npm run verify:rolemage --prefix packages/morphology-analysis -- /path/to/rolemage-swcs
npm run dev -- --host 127.0.0.1
```

Use Node 24 for parity with the tested engine environment. Point the verifier
to a directory of the 136 standardized Rolemage files. The SWCs are external
test inputs. Use the working archive URL and record source identity and file
version for computational reproducibility. The gallery's Mac testing
used the browser at the local Vite URL. Use the port printed by Vite.

The viewer and engine tests and builds passed on the gallery merge.
In the earlier scientific cross-check, all 9,248 Sholl counts matched an
independent NumPy quadratic calculation. Shell values differed by at most
2.7e-12 µm. Matching original SWC coordinates with NeuroM sections gave
maximum errors of 0.000476 µm for terminal path lengths and 0.000061 rad for
angles. Synthetic tests cover double crossings, tangencies, shared vertices,
soma attachment lengths, mixed types, and degenerate angles. The included
Rolemage verifier checks the full cohort's counts, cable conservation and
independent upstream path sums. The NumPy/NeuroM comparison was a separate
workspace check. Re-run the relevant verification when changing formulas,
scope, or dataset. The next round begins with GUI design review only.
