# Validation

We compared this package with two established Python libraries,
[NeuroM](https://github.com/openbraininstitute/NeuroM) 4.0.6 and
[NAVis](https://navis-org.github.io/navis/) 2.0.0, using their own functions. All three
give the same results, apart from rounding and two small differences in definition.

## The cells

All 742 cells of three papers on NeuroMorpho.Org:

| PMID | Cells | How the files write the soma |
|---|---|---|
| `39576005` | 136 neurons | No soma points |
| `32463356` | 14 cortical neurons | Two or three soma points |
| `25980955` | 592 microglia, typically 40 µm tall | Three soma points |

## The results

Each point in a large plot is one value, from this package and from a library. Points on
the line agree. The two strips below show the library's value minus ours. Many axes are
logarithmic, because microglia are so much smaller than neurons.

### Per cell

One value for each cell.

[![Nine per-cell measurements from this package plotted against NeuroM and NAVis, with the difference from each library below](images/validation-per-cell.png)](images/validation-per-cell.png)

| Measurement | NeuroM | NAVis |
|---|---|---|
| Cable length, Y extent | Within 0.002 µm | Within 0.001 µm |
| Process area | Within 0.03 µm² (0.0002%) | Within 0.0002 µm² |
| Branch points | Identical | 1 to 3 lower in 259 of 742 cells |
| Tips | Identical | Identical |
| Maximum branch order | Identical | Not in NAVis |
| Mean branch length | Lower in 259 of 742 cells | Identical |
| Mean tortuosity | Lower in 235 of the same cells | Identical |
| Partition asymmetry | Identical | Not in NAVis |

### Sholl, tips and angles

Many values for each cell: one for each Sholl sphere, tip or fork.

[![Sholl crossings, tip path length, local fork angle and remote fork angle from this package plotted against NeuroM and NAVis, with the difference from each library below](images/validation-sholl-tips-angles.png)](images/validation-sholl-tips-angles.png)

| Measurement | NeuroM | NAVis |
|---|---|---|
| Sholl crossings | 2 lower in 9 of 7,416 counts | 2 lower in the same 9 counts |
| Tip path length | Within 0.0005 µm | Within 0.008 µm |
| Local fork angle | Within 0.0001 rad | Identical |
| Remote fork angle | Within 0.0001 rad | Not in NAVis |

## Why some values differ

These are choices about what to count, not errors in any of the three.

- **Forks at the first point.** NAVis does not count a fork at the very first point of a
  tree, or measure its angle. This package and NeuroM do. It shows most in PMID
  `39576005`, whose files start at a neurite point and not at a soma.
- **Branches without length.** A fork at the first point has no branch before it. NeuroM
  averages in a branch of length 0 there, which lowers its mean branch length and
  tortuosity. This package and NAVis do not. Leaving those branches out of NeuroM's
  averages removed the difference in every one of these cells.
- **Segments that cross a sphere twice.** A straight segment can dip into a Sholl sphere
  and out again. This package counts both crossings. NeuroM and NAVis look only at the
  segment's two ends, so they count none.
- **Rounding.** NeuroM stores positions and radii, and NAVis adds up path lengths, with fewer
  digits.

## How the comparison was made fair

No SWC file was changed or left out. Three settings put the programs on equal terms:

- **Soma zone.** Neither library has a [soma zone](algorithms.md#the-soma), so ours was
  set to 0.
- **Soma points.** NAVis counts soma points as part of the tree, which can add 2% to cable
  length. They were removed with NAVis's own function before it measured each cell,
  because this package leaves them out too.
- **Sholl spheres.** All three used the same center and spheres, 40 µm apart for neurons
  and 5 µm for microglia. Counts stop one sphere past each cell's last crossing. Beyond
  it every count is zero, which would make the agreement look better than it is.

The last setting matters because of one file. In `GP-III-3-1-PY_C12` of PMID `25980955`,
every process lies about 1,690 µm deeper than the soma, though the cell is only 45 µm
across. This is probably an error in the file. The cell is included.

NeuroM offers two kinds of partition asymmetry. We used its `uylings` option, which has the
same definition as ours. Its default gives somewhat different numbers.

Tips and forks have no shared names, so they were matched by sorting the values within
each cell. Only whole cells were compared, not [compartments](analysis-tables.md#compartments).

## Other checks

- The analysis code has automated tests on small cells with known answers.
- The whole Per cell table was recalculated with SciPy for all 742 cells, and by
  compartment for the 14 cortical neurons.
- [Root angles](algorithms.md#root-angles) were recalculated by sampling each branch every
  0.02 µm. We did not run the TREES Toolbox itself, which needs MATLAB.
- **Radial cable** is not compared with other software: neither library cuts cable
  exactly at each sphere.

## Run it yourself

You can repeat this comparison, or run it on any other paper by its PMID. See
[Compare with Python](development.md#compare-with-python).
