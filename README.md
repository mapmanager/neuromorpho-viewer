# Neuron Morphology Viewer

View neuron reconstructions (SWC files) in 3D in your browser, measure them, and
plot groups of cells. Nothing to install.

**[Open the viewer](https://mapmanager.github.io/neuromorpho-viewer/)** and either:

- **Load a paper.** Enter its journal PMID, for example `39576005`, and press
  **Fetch**. Every matching cell on [NeuroMorpho.Org](https://neuromorpho.org/)
  is listed. Click a row to see that cell in 3D, or **Load gallery** to see them all.
- **Open your own files.** Press **Open SWC** for one file, or **Open folder** for a
  folder and its subfolders. The files stay on your computer.

## What it does

- **View:** orbit a cell as tubes or lines, with a scale bar and screenshots, or
  browse a whole paper as a gallery.
- **Check:** see how each file writes its soma, and get warnings about anything
  unusual. Files that cannot be read are skipped and listed.
- **Measure:** run every analysis on one cell, a whole paper or a folder with one
  button.
- **Plot:** compare groups in linked plots, filtered by species. PMID `39576005`
  can also be filtered by Ch+/Ch-, a special case for that paper. Your own files
  are grouped by folder, so put each group in its own subfolder. Click a point to
  see that cell.
- **Save:** keep runs from a PMID in your browser and reopen them later. Runs on
  your own files are not saved, so run them again after opening the files.

## Analyses

| Table | One row per | Measures |
|---|---|---|
| Per cell | Cell | Primary processes, branch points, first- and second-order processes, tips, cable length, convex hull volume, area and sphericity, projected area, maximum diameter, extents, cable density |
| Sholl | Cell and radius | Exact 3D crossings of spheres around the soma |
| Radial cable | Cell and shell | Cable length between successive spheres |
| Tips | Tip | Path length to the soma |
| Angles | Two-way fork | Local and remote angle between the branches |

The analysis code is a separate TypeScript package that also runs without a
browser. Its [README](packages/morphology-analysis/README.md) gives the
definitions, including [how the soma is handled](packages/morphology-analysis/README.md#how-the-soma-is-handled).
The viewer does not run statistical tests.

## Similar software

A short survey, not a complete list. None of these projects is affiliated with
this one.

| Project | Runs in | What it offers |
|---|---|---|
| **L-Measure** | Desktop (its web version is a Java applet, which current browsers do not run) | Many morphology measurements for single cells and groups, from the group behind NeuroMorpho.Org. [Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC4340709/) · [NITRC](https://www.nitrc.org/projects/lmeasure) |
| **HBP Neuron Morphology Viewer** | Browser | Views, edits and converts SWC and Neurolucida files. [Site](https://neuroinformatics.nl/HBP/morphology-viewer/) · [Abstract](https://www.frontiersin.org/10.3389/conf.fninf.2016.20.00079/event_abstract) |
| **NeuroMorph** (Neurodesk) | Browser | Checks SWC files and folders, and measures morphology and Sholl. [Site](https://microscopyapps.sciget.org/neuromorph/) · [GitHub](https://github.com/neurodesk/webapps/tree/main/apps/neuromorph) |
| **Neuron SWC Editor** | Browser | Views and edits SWC files in 2D and 3D, with NeuroMorpho search. [Site](https://deangeckt.github.io/swc_editor/) · [GitHub](https://github.com/deangeckt/swc_editor) |
| **SNT** (Fiji) | Desktop | Traces neurons from images and measures them, including Sholl. [Site](https://imagej.net/plugins/snt/) |
| **neuTube** | Desktop | Reconstructs neurons from fluorescence volumes and edits SWC files. [Site](https://www.neutracing.com/) · [Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC4586918/) |
| **NeuroM** | Python | Library of morphology measurements. Reference for several definitions used here. [GitHub](https://github.com/openbraininstitute/NeuroM) |

This project's focus is going from a paper's PMID, or a folder of files, to a
gallery, measurements and linked group plots in one page. It does not trace or edit neurons.

## Cite

See [`CITATION.cff`](CITATION.cff), or use **Cite this repository** on GitHub.
Please also cite NeuroMorpho.Org and the papers whose cells you use.

Made by Robert H. Cudmore. More projects: [mapmanager.net](https://mapmanager.net).

License: [GNU GPL v3](LICENSE).

## SWC file format

Source of truth for `.swc` / `.CNG.swc` layout and compartment type codes:

**[SWC specification](https://swc-specification.readthedocs.io/en/latest/index.html)**

(NeuroMorpho.org follows this standardized SWC convention. Our parser in
`src/swc-viewer/parseSwc.ts` implements that 7-column point matrix.)

**Note:** The live site requests data directly from `neuromorpho.org`. Local
`npm run dev` sends the same requests through a Vite proxy.

`SwcViewer` (`src/swc-viewer/`) is framework-agnostic. NeuroMorpho helpers live in
`src/neuromorpho/`. Agent and edit rules are in [`AGENTS.md`](AGENTS.md).

## Local run

### Viewer (Node)

```zsh
cd /path/to/cs_project/neuromorpho-viewer
npm install
npm test
npm run dev
```

Plots need the NicePool element, built once in the sibling
`mapmanager-web-components` checkout:

```zsh
cd /path/to/cs_project/mapmanager-web-components
npm ci
npm run build:element --workspace @mapmanager/nicepool
```

Restart `npm run dev` afterwards. Set `NICEPOOL_ROOT` to use another checkout.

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
