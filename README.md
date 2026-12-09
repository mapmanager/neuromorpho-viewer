# neuromorpho-viewer

Standalone Vite + TypeScript viewer for NeuroMorpho.Org SWC reconstructions
(Three.js). Independent of IPFX Browser / CloudScope.

## Local run

### Viewer (Node)

```zsh
cd /path/to/cs_project/neuromorpho-viewer
npm install
npm test
npm run dev
```

In the GUI: enter a journal PMID (default `39576005`) → **Fetch** (NeuroMorpho
`reference_pmid` via the Vite `/nmo-api` proxy) → click a catalog row → lazy-load
that cell’s `.CNG.swc`, Morphometry (`/api/morphometry/id/{id}`), and Raw JSON.
**Local SWC Analysis** is computed from the loaded file. **Open SWC** still works
for local files.

`SwcViewer` (`src/swc-viewer/`) is framework-agnostic. API helpers live in
`src/neuromorpho/`.

### Optional: batch-fetch SWCs (Python / uv)

```zsh
cd /path/to/cs_project/neuromorpho-viewer
uv sync --python 3.13
uv run python fetch_neuromorpho.py
```

Output lands in `nmo_<pmid>/` next to this README (gitignored).

## Notes

- **CNG** = **Computational Neuroanatomy Group**. A `.CNG.swc` is still an SWC
  text file: NeuroMorpho’s standardized “CNG version” (soma-centered, PCA-aligned),
  not a separate binary format.
- Query tip: MetaData UI filter is labeled `pmid`, but the API field is
  `reference_pmid` (use journal PMID `39576005`, not preprint `39149491`).

## Study context (default PMID)

- **Paper**: *Comparative physiology and morphology of BLA-projecting NBM/SI cholinergic neurons in mouse and macaque*
- **Journal PMID**: `39576005` — NeuroMorpho lookup key (**136** cells, archive `Rolemage`)
- **Ephys**: DANDI:001261 (NWB). Morphology↔NWB name mapping is deferred.
