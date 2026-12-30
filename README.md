# Neuron Morphology Viewer

[![DOI: 10.5281/zenodo.25811864](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25811864-blue)](https://doi.org/10.5281/zenodo.25811864)
[![Latest release](https://img.shields.io/github/v/release/mapmanager/neuromorpho-viewer)](https://github.com/mapmanager/neuromorpho-viewer/releases/latest)
[![License: GPL-3.0](https://img.shields.io/github/license/mapmanager/neuromorpho-viewer)](LICENSE)

Thousands of published neurons can be downloaded by anyone. Comparing them is still
harder than it should be: you find the files, install software, write a script, and
only then learn whether two groups of cells really differ.

This viewer puts those steps on one web page. Enter a paper's PMID and its cells
appear in 3D. Measure them all with one button, compare groups in plots, and click
any point to see the neuron behind it. It works on your own SWC files too, and they
never leave your computer.

**[Open the viewer](https://mapmanager.github.io/neuromorpho-viewer/)** ·
**[Explore an example](https://mapmanager.github.io/neuromorpho-viewer/?example=1)** ·
**[Read the documentation](https://mapmanager.github.io/neuromorpho-viewer/docs/)**

![The viewer with a gallery of neurons and linked box plots](docs/images/overview.jpg)

## What you can ask

- Do these two groups of cells differ in size or branching?
- Where are a cell's branches, and how far do they reach?
- Does a difference come from the axon, the basal dendrites or the apical dendrites?
- Is anything odd about these files before I trust the numbers?

It doesn't trace or edit neurons, or run statistical tests.
[Other tools](docs/similar-software.md) do that well.

## Under the hood

The viewer is a static site: it has no server of its own, and the analysis runs in
your browser. The [analysis code](packages/morphology-analysis/README.md) is a
separate TypeScript package that also runs without a browser. The docs explain
[every measurement](docs/analysis-tables.md) and
[how it is calculated](docs/algorithms.md).

To work on the code, run `npm ci`, then `npm run dev`. See
[Development](docs/development.md).

## How to cite

If you use this viewer in your research, please cite it:

> Cudmore, R. H. (2026). *Neuron Morphology Viewer: 3D SWC, Sholl and Convex Hull
> Analysis* [Computer software]. Zenodo. <https://doi.org/10.5281/zenodo.25811864>

This DOI always leads to the newest version. To cite the exact version you used, choose
it on the Zenodo page. Please also cite [NeuroMorpho.Org](https://neuromorpho.org/) and
the original papers for any cells you use.

Made by Robert H. Cudmore. More projects: [mapmanager.net](https://mapmanager.net).
License: [GNU GPL v3](LICENSE).
