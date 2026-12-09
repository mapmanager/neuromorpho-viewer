# neuromorpho-viewer

Browse and inspect neuron reconstructions from
[NeuroMorpho.Org](https://neuromorpho.org/) in the browser: fetch a publication
PMID, list matching cells, view standardized `.CNG.swc` morphology in 3D
(Three.js), and show NeuroMorpho Morphometry plus local SWC QA.

**Live site:** [https://mapmanager.github.io/neuromorpho-viewer/](https://mapmanager.github.io/neuromorpho-viewer/)

License: [GNU GPL v3](LICENSE).

## What it does

- Query NeuroMorpho by journal PMID (`reference_pmid`)
- Catalog table (species, Ch+/Ch-, regions, link to NeuroMorpho cell page)
- Lazy-load `.CNG.swc` into an orbitable 3D viewer (frusta or lines)
- Show curated **Morphometry** from `/api/morphometry/id/{id}`
- **Local SWC Analysis** from the parsed file (integrity + cable length)
- Optional **Open SWC** for local files

`SwcViewer` (`src/swc-viewer/`) is framework-agnostic. API helpers live in
`src/neuromorpho/`.

**Note:** Local `npm run dev` proxies NeuroMorpho through Vite (avoids CORS).
The GitHub Pages build calls `neuromorpho.org` directly; if the browser blocks
those requests, use **Open SWC** or run the app locally.

## Local run

### Viewer (Node)

```zsh
cd /path/to/cs_project/neuromorpho-viewer
npm install
npm test
npm run dev
```

### Optional: batch-fetch SWCs (Python / uv)

```zsh
cd /path/to/cs_project/neuromorpho-viewer
uv sync --python 3.13
uv run python fetch_neuromorpho.py
```

Output lands in `nmo_<pmid>/` (gitignored).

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

## Deploy

Pushes to `main` run `.github/workflows/pages.yml` (test, `vite build` with
`VITE_BASE=/neuromorpho-viewer/`, deploy to GitHub Pages).
