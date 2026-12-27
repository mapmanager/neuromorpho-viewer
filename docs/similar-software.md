# Similar software

Other tools for visualizing, measuring or tracing neurons. This is a short survey,
last checked in December 2026, not a complete list. None of these projects is
affiliated with this one.

## In the browser

| Software | What it is for |
|---|---|
| [NeuroMorph](https://microscopyapps.sciget.org/neuromorph/) | Checks SWC files and folders, and measures morphology and Sholl. From Neurodesk. |
| [Neuron SWC Editor](https://deangeckt.github.io/swc_editor/) | Views and edits SWC files in 2D and 3D. |
| [HBP Neuron Morphology Viewer](https://neuroinformatics.nl/HBP/morphology-viewer/) | Views, edits and converts SWC and Neurolucida files. The site did not respond when we checked. [Abstract](https://www.frontiersin.org/10.3389/conf.fninf.2016.20.00079/event_abstract). |
| [SharkViewer](https://github.com/JaneliaSciComp/SharkViewer) | JavaScript component for showing SWC files in a web page. |
| [CATMAID](https://catmaid.org) | Shared tracing and analysis of large image volumes, usually electron microscopy. |

## On your computer

| Software | What it is for |
|---|---|
| [SNT](https://imagej.net/plugins/snt/) | Traces neurons from images in Fiji and measures them, including Sholl. [PySNT](https://pysnt.readthedocs.io/en/latest/) uses it from Python. |
| [L-Measure](https://www.nitrc.org/projects/lmeasure) | Many measurements for single cells and groups, from the group behind NeuroMorpho.Org. Its web version is a Java applet, which current browsers do not run. [Paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC4340709/). |
| [neuTube](https://www.neutracing.com/) | Traces neurons from fluorescence images and edits SWC files. |

## For Python users

| Software | What it is for |
|---|---|
| [NeuroM](https://github.com/openbraininstitute/NeuroM) | Broad library of morphology measurements. A reference for several definitions used here. |
| [MorphIO](https://morphio.readthedocs.io/en/latest/) | Reads and writes SWC, Neurolucida and H5 morphology files. |
| [NAVis](https://navis-org.github.io/navis/stable/) | Analyzes, compares and plots neurons, including NBLAST. |
| [MorphoPy](https://github.com/berenslab/MorphoPy) | Sholl profiles, density maps and shape descriptions for comparing cell types. |
| [neuromorphopy](https://neuromorphopy.readthedocs.io/en/latest/) | Searches and downloads from NeuroMorpho.Org. |
| [treem](https://pypi.org/project/treem/) | Checks, edits and measures SWC files. |
| [TMD](https://github.com/BlueBrain/TMD) | Describes branching shape with topology. No longer maintained. |

## Where this viewer fits

It goes from a paper's PMID, or a folder of files, to a gallery, measurements and
linked group plots in one page, with nothing to install. It does not trace or edit
neurons. For those, or for scripted analysis, use one of the tools above.

Tools can give different numbers for the same cell because they define measurements
differently, most often at the soma and in Sholl counts. Compare
[our definitions](algorithms.md) before combining results.
