# Algorithms

How each measurement is made. Every section starts with the idea in plain
language, followed by the details for anyone who needs to reproduce or compare
results.

All analyses treat a cell as a skeleton: straight lines joining the points in the
SWC file. They measure positions and lengths in 3D. Only [process area](#size-and-convex-hull)
uses branch thickness.

## Settings

| Setting | Default | Used for |
|---|---|---|
| Soma zone | 5 µm | Finding where the soma ends in files that do not mark it. Affects branching and angles. |
| Radial step | 10 µm | Spacing of the spheres in Sholl and Radial cable. |

Both are under **Settings** in the Analysis panel, and are saved with each run.

## The soma

**The idea.** Most measurements need to know where the cell body is. Some files
mark it and many do not, so the viewer applies one set of rules to every cell.

**If the file marks a soma** (points of SWC type 1), those points are always used:

- The soma's center is their average position.
- Branches start at the first point attached to the soma.
- The line joining the soma to a branch is not real cable, so it is left out of
  every length and of Sholl crossings.

**If the file does not mark a soma:**

- The first point of the tracing is taken as the soma's center.
- Points connected to it within the **soma zone** are treated as part of the soma.
  Forks there are not counted as branch points and get no angle. This avoids
  counting the places where branches meet at the cell body as real forks.
- Cable inside the zone is still real tracing, so it is kept in every length and
  in Sholl.
- Setting the zone to 0 turns it off. The first point then counts as ordinary
  tracing.

The 5 µm default is a practical choice, not a measured soma size. If the zone is too
small, places where branches meet at the soma are counted as forks. If it is too large,
real forks near the soma are missed. For large or small somas, try another value and see
whether the branch counts change.

## Compartments

**The idea.** A cell's axon and dendrites do different jobs, so they are often
compared separately. When files label them, each part is measured on its own.

**Details.**

- A part is measured as if the other branches were not there, using the same rules
  as the whole cell.
- The soma's center is the same for every part.
- A line between two points belongs to the part of the point farther from the soma.
- An axon that leaves a dendrite counts as one primary process of the axon, and its
  branch orders start there. The place where it leaves is a fork in **All**, but not
  in the axon or the dendrite.
- The hull of a part holds that part's points and the soma's center.
- Tip path lengths always run back to the soma, through other parts if needed.

Cable length, process area, tips and Sholl crossings of the separate parts add up to **All**.
Hull measurements do not, because hulls overlap.

## Branching

!!! info "About the images"
    Images show how the viewer first plots each table. Click one to enlarge it. They all
    use PMID `27706253`: 41 pyramidal cells from layer 5b of rat barrel cortex, published by
    [Staiger et al. (2016)](https://pubmed.ncbi.nlm.nih.gov/27706253/). The axon was
    traced in 31 of them, so the axon group has fewer cells.
    [Open these cells in the viewer](https://mapmanager.github.io/neuromorpho-viewer/?pmid=27706253),
    where each one links to its NeuroMorpho.Org page.

[![The Per cell table, plotted as Branch points, Second-order processes, Branch points per primary and 2D hull area by compartment](images/branching.jpg){ align=right width=340 }](images/branching.jpg)

**The idea.** Count how many branches leave the cell body, and how often they
split. More forks mean a more complex cell.

**Details.**

- A **primary process** is a branch that leaves the soma.
- Each fork adds one **order**. The branches made by a primary process's first
  fork are first-order, and those made by the next forks are second-order.
- A fork into three or more branches is one branch point, but every branch it
  makes is counted.
- A **tip** is a point outside the soma with nothing after it.
- **Cable length per primary** is cable length divided by primary processes.
- **Maximum branch order** is the most forks between the soma and any tip. Primary
  processes are order 0, while some papers start at 1.
- **Mean branch length** averages the stretches of cable between one fork and the next,
  and from the last fork to a tip. The first stretch starts at the soma's edge. A
  change of SWC type along the way does not end a stretch.
- **Mean tortuosity** averages each stretch's length divided by the straight line between
  its ends. 1 is perfectly straight. It rises when points are closely spaced and jittery,
  so compare cells traced in the same way.
- Every stretch counts equally in these two averages, whatever its length. Many short
  twigs therefore lower the mean branch length, even if most of the cable is in long branches.
- **Partition asymmetry** shows how unevenly tips are shared at forks. At each two-way
  fork, with *a* tips beyond one branch and *b* beyond the other, it is
  |*a* − *b*| / (*a* + *b* − 2), or 0 if both are 1. The value is the mean over those
  forks, as in [Van Pelt et al. (1992)](https://doi.org/10.1007/BF02459929). 0 is
  perfectly even, and 1 means every fork splits off a single tip.
- Forks into three or more branches get no asymmetry, because it is defined for two. Their
  tips still count at the forks before them.
- For a [compartment](#compartments), partition asymmetry treats the point where a branch
  changes to another type as an ending. The **Tips** count does not, because the branch
  goes on.

!!! note "Naming differs between papers"
    Some papers call the branches leaving the soma first-order. Check the
    definition before comparing numbers.

## Size and convex hull

[![The Per cell table with the Convex hull preset: hull volume, hull area, sphericity and cable density by compartment](images/convex-hull.jpg){ align=right width=340 }](images/convex-hull.jpg)

**The idea.** Imagine shrink-wrapping the cell. The wrapping is its **convex
hull**, and its volume estimates how much tissue the cell reaches into. A cell can
have a lot of cable packed into a small hull, or a little cable spread across a
large one.

**Details.**

- **Cable length** adds the length of every line between neighboring points.
- **Process area** is the surface area of the same cable. Each line is a tube that
  tapers between the radii of its two points, without its ends. The soma is left out.
  It is only as good as [the thickness in the file](swc-format.md#thickness-that-was-not-measured).
  A single radius on more than half of a cell's points gives a warning. That cutoff is our
  own choice, meant to catch files where a default was used instead of a measurement.
- The **3D hull** is the smallest convex shape holding every point of every branch,
  plus the soma's center. Its volume and area are exact for that shape. Only the soma's
  center is added, not its outline, so results do not depend on how a file writes its soma.
- The **2D hull** is the smallest convex outline around the same points after
  dropping Z.
- **Sphericity** is the surface area of a sphere with the hull's volume, divided
  by the hull's own area.
- **Maximum diameter** and the **X, Y and Z extents** use the same points as the
  hull. The extents follow the file's own axes, so they depend on how the cell was
  oriented.
- **Soma to 3D hull centroid** is the distance from the soma's center to the 3D hull's
  center of mass.
- **Cable density** is cable length divided by 3D hull volume.

Both hulls are sensitive to single long branches. One stray branch can greatly
increase them, so look at outliers in 3D.

### 2D or 3D hull

| Your cells | Prefer |
|---|---|
| Filled in brain slices | 2D hull area |
| Complete in all three dimensions, such as whole-brain imaging | 3D hull volume |

Brain slices are thin, so branches are cut off at the surfaces and the tissue often
shrinks in depth. The 3D hull then depends on how thick the slice was. The 2D hull
ignores depth.

The 2D hull always uses the file's X and Y axes. NeuroMorpho.Org rotates many of its
files so that Z is the cell's shallowest direction. The 2D hull is then the cell seen
from its widest side, which may not be exactly the plane of the slice.

2D areas are only comparable between cells that are oriented the same way. 3D volumes
do not depend on orientation.

Published 2D hull areas may leave out the axon. To compare with one, choose
**Dendrites** from the [Compartment list](analysis-tables.md#compartments).

## Root angles

**The idea.** Do branches run straight out from the soma, or do they wander sideways
and turn back? Direct branches reach far with little cable.

**Details.**

- The **root angle** at a point is the angle between the branch and the straight line
  from the soma's center through that point. 0 runs straight out, 1.57 rad (90°) runs
  sideways and 3.14 rad (180°) runs straight back.
- **Mean root angle** is the average over all cable. It is calculated exactly along
  each line, so it does not depend on how closely points are spaced.
- **Centripetal bias** (κ) is one number for how closely the root angles cluster around
  straight out. 0 means no preferred direction, and a negative value means branches
  mostly run back toward the soma.
- Centripetal bias is a fit, as in
  [Bird and Cuntz (2019)](https://doi.org/10.1016/j.celrep.2019.04.097) and their TREES
  Toolbox. Cable is sorted into 24 equal bins of root angle, and a 3D von Mises
  distribution is fitted to them by least squares. The TREES Toolbox first redraws the
  cell with points 1 µm apart, so its values can differ slightly.
- A simpler formula could get κ directly from the average direction. We use the fit so
  that values can be compared with published ones.

Centripetal bias varies widely between similar cells, especially when it is large. Mean
root angle is steadier, so look at both.

!!! warning "X, Y and Z must use the same units"
    Making a whole cell larger or smaller does not change its root angles. Stretching only
    some axes does. If a file has X and Y in pixels but Z in µm, both measurements are wrong.

## Sholl analysis

[![The Sholl table, plotted as mean crossings at each radius for the whole cell, apical dendrites, axon and basal dendrites](images/sholl.jpg){ align=right width=340 }](images/sholl.jpg)

**The idea.** Draw larger and larger spheres around the soma and count how many
branches cross each one. The result shows where a cell is most branched and how far
it reaches.

**Details.**

- Spheres are centered on [the soma](#the-soma) and spaced by the **radial step**,
  starting one step out. The last one lies just beyond the farthest cell in the
  run, so all cells share the same radii.
- Crossings are found exactly, by calculating where each line meets each sphere in
  3D.
- A branch that crosses, turns back and crosses again counts each time. A branch
  that only touches a sphere without passing through is not counted.
- When a point lies exactly on a sphere, it counts once if cable continues on both
  sides.
- For very large cells the step is widened, so there are never more than about
  1,000 spheres.

Classic Sholl analysis is often done on flat images with circles. Counts from
flattened images can differ from these 3D counts.

## Radial cable length

[![The Radial cable table, plotted as mean cable length in each shell for each compartment](images/radial-cable.jpg){ align=right width=340 }](images/radial-cable.jpg)

**The idea.** Sholl counts crossings. This measures how much cable lies between
one sphere and the next, which shows where most of the cell's length is.

**Details.**

- The shells use the same spheres as Sholl, plus one from the center out to the
  first sphere.
- A line that passes through several shells is cut exactly at each sphere, and each
  piece is added to its own shell.
- Adding all the shells for a cell gives its total cable length.

## Tip path length

[![The Tips table, plotted as path length by compartment](images/tips.jpg){ align=right width=340 }](images/tips.jpg)

**The idea.** How far does a signal travel along the branch between the soma and an
ending? This follows the branch's path, so it is longer than the straight-line
distance for a winding branch.

**Details.**

- Lengths are added along the path from the soma to each tip.
- With a marked soma, the path starts at the first point of the branch, not at the
  soma's center. Without one, it starts at the first point of the tracing.
- Every ending in the file is measured, including any short stub inside the soma
  zone. There can therefore be slightly more rows here than **Tips** in the Per
  cell table.

## Fork angles

[![The Angles table, plotted as local angle by compartment](images/angles.jpg){ align=right width=340 }](images/angles.jpg)

**The idea.** When a branch splits in two, how wide is the split? The local angle
describes the split itself, and the remote angle describes where the two branches
end up.

**Details.**

- The **local angle** is measured at the fork, between the first point along each
  branch.
- The **remote angle** is measured at the fork, between the last point of each
  branch: its next fork, its tip, or where its SWC type changes. Mean branch length
  does not stop at a change of type, so the two can end at different points.
- Only forks into exactly two branches are measured. Forks inside the soma are
  skipped.
- Local angles depend on how closely points are spaced near the fork, so be careful
  when comparing cells traced with different software.
- An angle is empty if a branch has no length to give it a direction.

## Averages and statistics

Sholl and Radial cable open as lines. Each point is the mean of all plotted cells at
that distance, and the bar is its standard error (SE). A cell that does not reach a
distance counts as zero there. A cell whose file has no axon is left out of the axon
line, so lines can average different numbers of cells.

The plots can show means and spread, but the viewer does not run statistical tests.
See the note about [independent rows](analysis-tables.md#analysis-tables) before
testing tip or angle data elsewhere.

## Checking the results

The measurements match two established Python libraries, NeuroM and NAVis, on 742 cells.
See [Validation](validation.md) for the figures, the small differences and their reasons.
