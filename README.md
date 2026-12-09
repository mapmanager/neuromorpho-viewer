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
- Lazy-load `.CNG.swc` into an orbitable 3D viewer (tubes or lines)
- Viewer Options chrome: render mode, line width, scale bar, fit, screenshots
- Show curated **Morphometry** from `/api/morphometry/id/{id}`
- **Local SWC Analysis** from the parsed file (integrity + cable length)
- Optional **Open SWC** for local files

`SwcViewer` (`src/swc-viewer/`) is framework-agnostic. API helpers live in
`src/neuromorpho/`. Agent/edit rules: [`AGENTS.md`](AGENTS.md).

## SWC file format

Source of truth for `.swc` / `.CNG.swc` layout and compartment type codes:

**[SWC specification](https://swc-specification.readthedocs.io/en/latest/index.html)**

(NeuroMorpho.org follows this standardized SWC convention. Our parser in
`src/swc-viewer/parseSwc.ts` implements that 7-column point matrix.)

**Note:** Local `npm run dev` proxies NeuroMorpho through Vite (avoids CORS).
The GitHub Pages build calls `neuromorpho.org` directly; if the browser blocks
those requests, use **Open SWC** or run the app locally.

## Related SWC viewers

Other browser tools for inspecting or editing SWC morphology (not affiliated
with this repo):

| Project | What it offers | Links |
|---|---|---|
| **Neuron SWC Editor** (`deangeckt/swc_editor`) | In-browser **2D + 3D** view/edit of `.swc`, branch edits, PNG export, NeuroMorpho search, MICrONS-oriented workflows | [GitHub](https://github.com/deangeckt/swc_editor) · [Live](https://deangeckt.github.io/swc_editor/) |
| **neuTube** | Desktop neuron reconstruction from fluorescence volumes; load/view/edit SWC (tubes, lines, spheres). Successor workflows live in Atlas | [neutracing.com](https://www.neutracing.com/) · [Paper (eNeuro)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4586918/) |

This project focuses on NeuroMorpho PMID cataloging plus a reusable display-only
`SwcViewer` (tubes/lines, local QA, morphometry panel)—not full morphology editing.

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
