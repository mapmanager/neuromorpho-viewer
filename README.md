# Neuron Morphology Viewer

View neuron reconstructions (SWC files) in 3D in your browser, measure them, and
plot groups of cells. Nothing to install.

The [documentation](https://mapmanager.github.io/neuromorpho-viewer/docs/) explains
every measurement and how it is made.

**[Open the viewer](https://mapmanager.github.io/neuromorpho-viewer/)** and either:

- **Explore an example.** [Open 136 neurons](https://mapmanager.github.io/neuromorpho-viewer/?example=1) from one paper, already
  measured and plotted.
- **Load a paper.** Enter its journal PMID, for example `39576005`, and press
  **Fetch**. Every matching cell on [NeuroMorpho.Org](https://neuromorpho.org/)
  is listed. Click a row to see that cell in 3D, or load them all as a
  gallery.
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
| Per cell | Cell | Primary processes, branch points, first- and second-order processes, tips, cable length, 2D hull area, 3D hull volume, surface area and sphericity, maximum diameter, extents, cable density |
| Sholl | Cell and radius | Exact 3D crossings of spheres around the soma |
| Radial cable | Cell and shell | Cable length between successive spheres |
| Tips | Tip | Path length to the soma |
| Angles | Two-way fork | Local and remote angle between the branches |

The analysis code is a separate TypeScript package that also runs without a
browser. Its [README](packages/morphology-analysis/README.md) gives the
definitions, including [how the soma is handled](packages/morphology-analysis/README.md#how-the-soma-is-handled).
The viewer does not run statistical tests.

## Similar software

See [Similar software](docs/similar-software.md) for a short survey, including
L-Measure, the HBP Neuron Morphology Viewer, NeuroMorph, SNT and NeuroM.

This project's focus is going from a paper's PMID, or a folder of files, to a
gallery, measurements and linked group plots in one page. It does not trace or
edit neurons.

## Cite

See [`CITATION.cff`](CITATION.cff), or use **Cite this repository** on GitHub.
Please also cite NeuroMorpho.Org and the papers whose cells you use.

Made by Robert H. Cudmore. More projects: [mapmanager.net](https://mapmanager.net).

License: [GNU GPL v3](LICENSE).

## Development

```zsh
npm ci
npm test
npm run dev
```

See [Development](docs/development.md) for plots, docs, Python tools and
publishing, and [SWC file format](docs/swc-format.md) for the files the viewer
reads. Agent and edit rules are in [`AGENTS.md`](AGENTS.md).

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
