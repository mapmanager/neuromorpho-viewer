# Changelog

What changed in each release, for people who use the viewer or its analysis.

## Unreleased

### Added

- Count visits to the public site with GoatCounter, without cookies. Your files and the papers you open are not sent.

## 0.2.1 (2026-12-30)

The viewer, its measurements and its docs are the same as in 0.2.0.

### Added

- Archive each release on Zenodo, starting with this one, so it has a DOI to cite.

## 0.2.0 (2026-12-29)

Every measurement from 0.1.0 gives the same results. Results now carry `algorithm_version`
0.4.0, because there are new ones.

### Added

Measurements

- Measure process area, cable length per primary process, mean root angle and centripetal bias for each cell.
- Measure maximum branch order, mean branch length, mean tortuosity and partition asymmetry for each cell.
- Plot the new measurements with two more presets, **Branch shape** and **Direction and area**.
- Get a warning when most points in a file share one radius, because process area may then not reflect real thickness.

Start screen and loading

- Choose between two examples, with a progress bar while one downloads, or try two more papers from NeuroMorpho.Org.
- Take a guided tour of the viewer from the start screen, the Info panel or the docs.
- See the progress while NeuroMorpho.Org lists the cells of a paper, and a clear message with **Try again** when it does not answer. A lost connection is tried again by itself.
- See the authors, year and title of the loaded paper in the Collection panel.
- Click the viewer's name to return to the start screen.

Plots

- Change point size, raw points, mean, error bars and histogram bins in one **Plot options** panel, also from a button beside the preset list. **Apply to all plots** copies each change to the others.
- Copy or save a plot as a PNG image.

Install and offline use

- Install the viewer as an app, with its own window and icon.
- Use the viewer, plots and examples without internet once you have opened some cells. Loading cells from NeuroMorpho.Org and reading the docs still need it. The start screen switches to a new version by itself, unless cells are open in another tab.
- See the version and build details in the Info panel, to include when you report a problem.

### Changed

- A group keeps its color in every type of plot, and raw points match their box or violin.
- Points in plots are smaller, so crowded groups are easier to read.
- The summary table of a line plot or histogram has one block of columns per group.

### Fixed

- Switching between light and dark now also changes plots that are already open.
- Axis titles no longer overlap long or tilted labels.
- A PMID with no cells shows a message instead of an empty page.
- Text that is not a number in the PMID box no longer closes the cells you have open.

## 0.1.0 (2026-12-27)

First release.

- View SWC files in 3D, from NeuroMorpho.Org by PMID or from your computer.
- Measure Sholl profiles, branching, path lengths, bifurcation angles and convex hulls, for the whole cell and by compartment.
- Plot groups of cells, and download the analysis tables.
- Measure a folder of SWC files from the command line.
- Compare results with NeuroM and NAVis.
