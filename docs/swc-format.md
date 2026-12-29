# SWC file format

An SWC file describes the shape of one traced neuron or glial cell. It is plain
text, so you can open it in any text editor.

The name comes from the format's first designers, Ed Stockley, Howard Wheal and
Robert Cannon. It was introduced in 1998 with an online archive of hippocampal
neurons, and is now the most common way to share reconstructions.

## The idea

A tracing is a set of points joined by straight lines. Each point has a position, a
thickness and one **parent**, the point it is joined to on the way back to the
start. Following parents from any point always leads to the same first point,
called the **root**.

This makes a tree. A point with two or more children is a fork, and a point with
none is a tip. Forks and tips are not marked in the file. They follow from the
parents.

## The seven columns

Lines starting with `#` are comments, often used for notes about the cell. Every
other line is one point, with seven numbers separated by spaces:

| Column | Name | Meaning |
|---|---|---|
| 1 | ID | Number identifying the point. A positive whole number. |
| 2 | Type | What the point belongs to. See [types](#types). |
| 3 | X | Position in µm. |
| 4 | Y | Position in µm. |
| 5 | Z | Position in µm. |
| 6 | Radius | Half the thickness, in µm. |
| 7 | Parent | ID of the point it is joined to, or `-1` for the root. |

## An example

A soma with one dendrite that splits in two:

```text
# ID Type  X   Y   Z  Radius Parent
1    1     0   0   0  6.0    -1
2    3     8   0   0  1.0     1
3    3    20   0   0  0.8     2
4    3    30  10   0  0.5     3
5    3    30 -10   2  0.5     3
```

Point 1 is the soma and the root. The dendrite runs through points 2 and 3. Point 3
is the parent of both 4 and 5, so it is a fork. Points 4 and 5 are tips.

## Types

| Type | Meaning |
|---|---|
| 0 | Undefined |
| 1 | Soma |
| 2 | Axon |
| 3 | Basal dendrite |
| 4 | Apical dendrite |
| 5 | Custom |
| 6 | Unspecified neurite |
| 7 | Glial process |
| Above 7 | Custom |

Types 0 to 4 are used in much the same way everywhere. Older files and some
software use 5 and above differently, so check where a file came from.

## Special cases

The format leaves some choices open, and files differ. These are the cases we know
about, and what this viewer does with each.

### No soma

Many files have no type 1 points. The tracer may have marked only the branches, or
the cell body may not have been filled. The root is then just where the tracing
starts, usually near the soma. The viewer uses it as the soma's center. See
[how the soma is handled](algorithms.md#the-soma).

### One soma point

A single type 1 point describes the soma as a sphere.

### Three soma points

NeuroMorpho.Org rewrites many somas as exactly three points that together describe
a cylinder:

```text
1 1 0  0 0 6 -1
2 1 0 -6 0 6  1
3 1 0  6 0 6  1
```

The first is the center. The other two are one radius away on either side, along Y.
The cylinder has the same surface area as a sphere of that radius. The three points
are one soma, not three, and the two extra points are not branches. The viewer
gives the same measurements for this form as for a single point.

### Many soma points

Some files describe the soma as a chain of points, like a short thick branch.
Others trace its outline, which the SWC specification does not allow. The viewer
uses the average position of all type 1 points as the center, and warns if they form
separate groups.

### Gap between the soma and a branch

The first point of a branch is joined to a soma point, but may sit some distance
away. That line is a connection, not traced cable, so the viewer leaves it out of
every length. It warns if a branch starts unusually far away.

### Files from NeuroMorpho.Org

Names ending in `.CNG.swc` are versions that NeuroMorpho.Org has standardized. CNG
stands for Computational Neuroanatomy Group. They are ordinary SWC files, but may
differ from the file the authors submitted, especially at the soma.

### Units

Positions and radii should be in µm. Nothing in the numbers shows whether they are,
and some files are in pixels. If a cell's size looks wrong, check this first.

### Thickness that was not measured

Some files give most points the same radius, or zero. This may be a default of the
tracing software and not a real measurement. The viewer warns about zero radii, and
when more than half of a cell's points share one radius. Only
[process area](algorithms.md#size-and-convex-hull) uses thickness.

### Flat tracings

If every point has the same Z, the cell was traced in 2D. Measurements that need a
volume are left empty.

## Files the analysis cannot read

These files are skipped and listed, never repaired:

- a line without exactly seven numbers, once any comment is removed
- an ID below 1, or the same ID used twice
- no root, or more than one
- a parent that is not in the file
- points joined in a loop

IDs may skip numbers, and a point may come before its parent, although the
specification asks for parents first.

The 3D view is more forgiving. It may still draw part of a file that the analysis
skips.

## References

- Cannon RC, Turner DA, Pyapali GK, Wheal HV (1998). An on-line archive of
  reconstructed hippocampal neurons. *Journal of Neuroscience Methods* 84, 49–54.
  [PubMed](https://pubmed.ncbi.nlm.nih.gov/9821633/). The original paper.
- [SWC specification](https://swc-specification.readthedocs.io/en/latest/swc.html).
  The current standard, [endorsed by INCF](https://incf.org/swc).
- Online conversion of reconstructed neural morphologies into standardized SWC
  format (2023). *Nature Communications*.
  [Free full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC10654402/). The paper
  behind the specification.
- [Soma format in NeuroMorpho.Org](https://neuromorpho.org/SomaFormat.html). How
  the archive writes somas, including the three-point form.
