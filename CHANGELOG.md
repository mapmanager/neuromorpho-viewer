# Changelog

What changed in each release, for people who use the viewer or its analysis.

## Unreleased

### Added

- Measure process area, cable length per primary process, mean root angle and centripetal bias for each cell.
- Measure maximum branch order, mean branch length, mean tortuosity and partition asymmetry for each cell.
- Get a warning when most points in a file share one radius, because process area may then not reflect real thickness.
- Install the viewer as an app, with its own window and icon.
- Choose between two examples, with a progress bar while one downloads.
- See the authors, year and title of the loaded paper in the Collection panel, and more papers to try on the start screen.
- Use the viewer, plots and examples without internet once you have opened some cells. Loading cells from NeuroMorpho.Org and reading the docs still need it.
- See the progress while NeuroMorpho.Org lists the cells of a paper, and a clear message with **Try again** when it does not answer. A lost connection is tried again by itself.
- Take a guided tour of the viewer from the start screen, the Info panel or the docs.
- Click the viewer's name to return to the start screen.
- See the version and build details in the Info panel, to include when you report a problem.

### Fixed

- The start screen switches to a new version by itself, unless cells are open in another tab.
- Switching between light and dark now also changes plots that are already open.

## 0.1.0 (2026-12-27)

First release.

- View SWC files in 3D, from NeuroMorpho.Org by PMID or from your computer.
- Measure Sholl profiles, branching, path lengths, bifurcation angles and convex hulls, for the whole cell and by compartment.
- Plot groups of cells, and download the analysis tables.
- Measure a folder of SWC files from the command line.
- Compare results with NeuroM and NAVis.
