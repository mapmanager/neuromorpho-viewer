# Morphology analysis roadmap

## Package and scope

Build the headless TypeScript engine in `packages/morphology-analysis/`.
Use its public entry point in Node and the browser. Keep catalog fetching,
filesystem access, workers, plotting, and rendering in the host application.

The outputs are Sholl crossings, cable length per radial shell, terminal path
lengths, local and remote bifurcation angles, and one row per cell with
branching, cable length, convex hull and extents. Use NeuroM
3.2.11 as the reference for metric definitions and known differences.
[NeuroM source](https://github.com/openbraininstitute/NeuroM/tree/v3.2.11/neurom/features)

## Rolemage baseline

The NeuroMorpho.org query for PMID 39576005 returned 136 Rolemage
reconstructions, 76 mouse and 60 monkey. The standardized SWCs contain
383,089 nodes, all type 6 (unspecified neurite). All roots are node 1 at
(0, 0, 0). The archive labels these files “Neurites, No Soma,” and MorphIO
3.5.1 with NeuroM 3.2.11 found no soma points. Use the tracing root as the
radial center and retain every edge out of it. The catalog calls the archive
Rolemage, while the standardized download path uses lowercase `rolemage`.

There are 246 edges out of roots, 1,502 tips and 1,256 non-root binary forks.
Another 110 binary forks are roots. MorphIO exposes 2,868 sections, including
110 one-point root sections. These contribute no cable. Preserve real root
edges. Forks within 5 µm of the root count as part of the soma by default, which
leaves 1,080 of the 1,366 forks. Use additional labeled fixtures to verify
compartment selection and section breaks at type transitions.

## Metric definitions and verification

- Sholl counts exact 3D centerline crossings at explicit radii. A single edge
  may cross twice. Exclude tangent contact and a terminal endpoint that only
  touches the sphere. Count a shared node once when selected incident cable
  occupies both sides locally. NeuroM uses endpoint bracketing, so compare its
  results with that known difference in mind.
- Radial cable length clips every selected edge to the shell bounds. It leaves
  out lines from a type-1 soma sample to a neurite, as Sholl does.
  Check length conservation when the shell grid covers the whole arbor.
- Terminal path length follows the full upstream path to each anatomical tip.
  A tracing without a soma starts at the root. For a type-1 soma, start at the
  first non-soma point and exclude the soma attachment edge from this metric.
- Local bifurcation angle uses the first noncoincident point of each daughter
  section. Remote angle uses the last point of each daughter section. A section
  ends at a fork, tip or immediately before the next type transition. Angles
  use radians. Report undefined angles and unsupported multifurcations.
- Use synthetic geometry with known answers before testing the Rolemage
  cohort. Use explicit common centers and radius grids for comparisons.
  Compare the paper's 10 µm Imaris profiles only after reconciling file and
  cohort membership, traced extent, and filament starting points.

## Initial verification

These checks predate the soma zone, so their fork counts include forks near the
root. The package ran on all 136 files using 10 µm radial steps. An independent
NumPy quadratic-intersection calculation matched all 9,248 Sholl counts and
all 9,248 shell lengths (maximum absolute shell difference 2.7e-12 µm).
None of the cohort's tested radii passed through a vertex within the boundary
tolerance. Synthetic fixtures exercise vertex ownership and tangencies.

Matching NeuroM sections to SWC coordinates gave 1,502 terminal lengths and
1,366 binary forks, including 110 root forks. Maximum absolute differences
were 0.000476 µm for terminal lengths, 0.000061 rad for local angles, and
0.000048 rad for remote angles. Run the package's Rolemage verifier for
the audited counts, shell length conservation and direct upstream path checks.

## Tables and viewer

Each analysis produces a named, versioned, rectangular scalar table with
stable row and cell IDs. Each column declares storage type, nullability,
description, units, axis label, category, categorical capability, and default
GUI visibility. Every table carries the effective analysis parameters and
algorithm version. The public parameter schemas describe editable inputs,
and runtime validation enforces the same scientific constraints. Keep display
settings in the host. Save the full result envelope with exports when settings
and provenance must survive CSV export.

Use one adapter for the NicePool custom element. Pool compatible tables with
matching scientific settings and add cohort metadata at the host boundary.
Show the unit of observation explicitly. A distribution over tips or forks
answers a different question from one summary per cell. Compare Sholl values
at a selected radius or show the profiles against radius.

## Later NeuroM coverage

Inventory each metric's formula, units, output grain, options, and reference
version before extending the API. Next families include Strahler order, partition asymmetry, path and radial distances, section
lengths and tortuosity, trunk and meander angles, radius and taper, neurite area
and volume, and profile summaries. Keep higher-level
cohort statistics separate from per-tracing measurements.

## Reference tools

- NeuroM 3.2.11 brackets each Sholl radius between a segment's endpoint
  distances. It misses a segment that starts and ends outside a sphere but dips
  inside, and can count edges separately at a node lying on the sphere.
- NAVis's Sholl counts opposite-side endpoint pairs, and its shell cable is
  approximate. CATMAID's `Arbor.js` also misses double crossings in one segment.

## Open work

- Compare species with a mean Sholl curve each. NicePool averages by one column.
- Compare cells at one radius, using the radius as a NicePool filter.
- Average tips and forks per cell before comparing groups.
- Add a log axis to NicePool. Hull volumes span several orders of magnitude.
- Extend the Python comparison to the other four tables.
- Reproduce the [reference paper's](https://pmc.ncbi.nlm.nih.gov/articles/PMC11583843/)
  Sholl curve, after matching its cells, origin and tracing extent.
