# Morphology analysis

Headless TypeScript analysis for a rooted SWC tracing. The public API has no
runtime dependencies. Build from this checkout after installing the viewer's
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

## Public API

Import from `@mapmanager/morphology-analysis` when the package is installed,
or use the built `dist/index.js` from a local checkout. Parse SWC text once.
The host supplies a stable cell ID, preferably a NeuroMorpho ID or a unique
local-file identity.

```ts
import {
  parseSwc, shollCrossings, radialCableLength, terminalPathLengths,
  bifurcationAngles, parameterSchemas,
} from "@mapmanager/morphology-analysis";

const tree = parseSwc(swcText);
const sholl = shollCrossings(tree, cellId, { radiiUm: [10, 20, 30] });
const cable = radialCableLength(tree, cellId, { shellEdgesUm: [0, 10, 20, 30] });
const tips = terminalPathLengths(tree, cellId);
const forks = bifurcationAngles(tree, cellId, { includeRootFork: true });
const editableShollInputs = parameterSchemas.sholl_crossings;
```

Each table carries its column descriptions and presentation hints, row grain,
stable row IDs, effective parameters, parameter schema version, and algorithm
version. Parameter metadata describes control types, bounds, optional values
and defaults. Validation rejects unknown keys and invalid settings. Radial
centers default to the root coordinate, including for multi-point somas. Pass
`centerUm` explicitly when a different anatomical center is intended.
`compartmentCode` selects one raw SWC type. Omit it for all neurites.
Use separate calls to get separate compartment profiles.

Radial analyses include edges whose child is a neurite sample, including the
first edge from a soma onto a neurite. Terminal paths with type-1 somas begin
at the first non-soma point. Sholl uses a 1e-9 µm boundary tolerance and
identifies shared crossings by SWC node ID. Coincident samples preserve their
original identities. Zero-length edges contribute no cable or interior
crossings. An undefined angle is a null cell with a node diagnostic.

Persist the full JSON result envelope to keep effective settings with the
rows. CSV alone holds the observation table and needs companion metadata for
reproducibility. A plot host should project the schema and rows into its own
plotting contract and use `row_id` for selection.
