# Neuron Morphology Viewer

[![The viewer with a gallery of neurons and linked box plots](images/overview.jpg){ align=right width=360 }](images/overview.jpg)

Visualize, measure and compare neuron reconstructions in your web browser. There is
nothing to install and no account to create.

[:lucide-external-link:{ .lucide } Open the viewer](https://mapmanager.github.io/neuromorpho-viewer/){ .md-button .md-button--primary }
[:fontawesome-brands-github: View the code on GitHub](https://github.com/mapmanager/neuromorpho-viewer){ .md-button }

## Who it is for { .beside-image }

Anyone who works with neuron reconstructions, also called tracings, and wants
answers without writing code. Glia work too. For example:

- You read a paper and want to view its cells in 3D.
- You want to know whether two groups of cells differ in size or branching.
- You have a folder of your own tracings and want to check and measure them.

Tracings are read from [SWC files](swc-format.md), the common format for neuron
reconstructions. An SWC file lists points along each branch, with a position, a
radius and the point it connects to.

## Get started

### Examples

The start screen has two examples, already measured and plotted. You can also open
them here:

- [Rat pyramidal neurons](https://mapmanager.github.io/neuromorpho-viewer/?example=27706253):
  41 neurons, colored by axon and dendrite type, from
  [Staiger et al., 2016](https://doi.org/10.1371/journal.pone.0164004).
- [Mouse and monkey neurons](https://mapmanager.github.io/neuromorpho-viewer/?example=39576005):
  136 neurons, cholinergic (Ch+) or not (Ch-), from
  [Luo et al., 2024](https://doi.org/10.1002/cne.70001).

Click a point in a plot to find that cell in the gallery.

New here? [Take a tour of an example](https://mapmanager.github.io/neuromorpho-viewer/?example=1&tour=1).
It shows what each part of the viewer does, one step at a time.

### Cells from a paper

1. Find the paper's **PMID**, the number in its PubMed address.
2. Type it in the box at the top and press **Fetch**. The start screen lists
   some to try.
3. Click a row to view that cell in 3D, or press **Load all cells** to view
   them all. **Single** and **Gallery** switch between the two views.
   Each cell fills its tile. To compare sizes, turn on **Same scale** in the
   gallery's options.

This works for papers whose cells are in
[NeuroMorpho.Org](https://neuromorpho.org/), a public archive of neuron
reconstructions.

### Your own files

Press **Open SWC** for one file, or **Open folder** for a folder and its
subfolders. Your files are read in your browser and are never uploaded. The site counts
visits with [GoatCounter](https://www.goatcounter.com/), without cookies.

!!! tip "Comparing groups"
    Put each group in its own subfolder, such as `control` and `treated`. Plots
    then group your cells by folder.

### Measure and plot

[![The Analysis panel after a run, with buttons to download and copy each table](images/analysis-panel.jpg){ align=right width=280 }](images/analysis-panel.jpg)

1. Open the **Analysis** panel and choose **Selected cell** or **All cells** as the
   source. **All cells** needs every cell of a paper loaded first.
2. Press **Run all analyses**.
3. Choose a table above the plots. If the files label axons and dendrites, also
   choose which [compartment](analysis-tables.md#compartments) to plot. Click a
   point to view that cell in 3D.

4. Under **Results** in the Analysis panel, download or copy the
   [tables](analysis-tables.md#download-or-copy).

To go back to the start screen, click the viewer's name at the top left.

**Save** keeps a run from a paper in your browser, so you can reopen it later.
Clearing your browser's data also deletes saved runs. Runs on your own files are
not saved, so download their results.

### Install as an app

You can install the viewer, so that it opens in its own window like other apps:

- **Chrome or Edge:** press the install icon at the right of the address bar.
- **Safari on a Mac** (macOS Sonoma or newer): choose **File > Add to Dock**.

Once you have opened some cells, the viewer also works **without internet**, installed or not. It
keeps about 21 MB in your browser: the viewer, the plots and both examples. You need
internet only to load cells from NeuroMorpho.Org, to show a paper's title from PubMed
and to read these pages.

The start screen switches to a new version by itself, a few seconds after it opens. If
the viewer has cells open in any tab or window, the switch waits until you close them and
open the start screen again. **This build**, in the Info panel, shows which version you have.

## What you can measure

| Question | Table |
|---|---|
| How big is the cell, and how much does it branch? | [Per cell](analysis-tables.md#per-cell) |
| How do branches spread out from the soma? | [Sholl](analysis-tables.md#sholl) and [Radial cable](analysis-tables.md#radial-cable) |
| How far is each ending from the soma? | [Tips](analysis-tables.md#tips) |
| How wide do branches split? | [Angles](analysis-tables.md#angles) |

[Analysis tables](analysis-tables.md) explains every measurement.
[Algorithms](algorithms.md) explains how each one is calculated.

## The gap it fills

Good tools already exist for tracing neurons, editing SWC files and scripting
measurements. Going from a published paper to a figure comparing its cells often
still means downloading files, installing software and writing code.

This site puts those steps in one page: find a paper's cells, view them, check
them, measure them, and compare groups in plots that stay linked to the 3D cells.

It does not trace or edit neurons, and it does not run statistical tests. See
[similar software](similar-software.md) for tools that trace, edit or script.

## Check your files first

SWC files vary in quality and in
[how they describe the soma](swc-format.md#special-cases). **Check SWC files**
in the Analysis panel lists anything unusual, such as a flat tracing or a branch
that starts far from the soma. Files that cannot be read are skipped and listed.
Warnings never change your data.

## How to cite

If you use this viewer in your research, please cite it:

> Cudmore, R. H. (2026). *Neuron Morphology Viewer: 3D SWC, Sholl and Convex Hull
> Analysis* [Computer software]. Zenodo. <https://doi.org/10.5281/zenodo.25811864>

This DOI always leads to the newest version. To cite the exact version you used, choose
it on the Zenodo page. Versions before 0.2.1 are not there.

Please also cite [NeuroMorpho.Org](https://neuromorpho.org/) and the original papers
for any cells you use.

## Contact

Made by Robert H. Cudmore. More projects are at
[mapmanager.net](https://mapmanager.net).
