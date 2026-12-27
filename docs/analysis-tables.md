# Analysis tables

**Run all analyses** makes five tables. Choose one from the **Table** list above
the plots.

| Table | One row for each | Use it to compare |
|---|---|---|
| [Per cell](#per-cell) | Cell | Overall size and branching |
| [Sholl](#sholl) | Cell and distance from the soma | How many branches reach each distance |
| [Radial cable](#radial-cable) | Cell and shell around the soma | Where the cable is |
| [Tips](#tips) | Branch ending | How far endings are from the soma |
| [Angles](#angles) | Two-way fork | How wide branches split |

Every table also carries the columns of the neuron table, such as species, strain,
brain region and cell type, or the folder of your own files. Use them to group and
color the plots. A cell with several rows repeats the same values on each. This page covers only the columns the
analysis calculates.

Lengths are in micrometers (µm), assuming the SWC file is in µm. An empty value
means the measurement cannot be made for that cell.

!!! warning "Rows are not always independent"
    In the Tips and Angles tables, a cell with more branches has more rows. Rows
    from the same cell are not independent samples. Average them within each cell
    before you compare groups statistically.

## Download or copy

After a run, **Results** in the Analysis panel lists the five tables.

- **Download all** saves a zip file with every table as CSV. It also holds
  `files.csv`, with each file's soma, warnings or why it was skipped, and
  `settings.json`.
- **CSV** saves one table, and **Copy** copies it to paste into a spreadsheet.

These hold every cell and compartment, whatever the plots show. They belong to the run
chosen in the **Run** list above the plots. `cell_id` is the cell's `neuron_id`.

## Compartments

Some files label the axon, basal dendrites and apical dendrites separately. Each
table then measures every part on its own, as well as the whole cell. Choose one
from the **Compartment** list above the plots.

| Compartment | What it covers |
|---|---|
| Each compartment | Every separate part in one plot. Sholl and Radial cable also show **All**. |
| Axon, Basal, Apical | One part. Basal and apical are the two kinds of dendrite. Other labels in the file, such as Custom, are listed too. |
| Dendrites | Basal and apical together. |
| All | Every branch, whatever its label. |

- Plots open on **Each compartment**.
- A cell has no rows for a part its file lacks. The file cannot show whether that
  part was absent or just not traced.
- If every branch in a collection has the same label, there is nothing to separate
  and the **Compartment** list is hidden.

See [how compartments are measured](algorithms.md#compartments).

!!! warning "Axons are often incomplete"
    Many papers trace the dendrites fully but only the start of the axon. **All**
    then depends on how much axon was traced. Use **Dendrites** to compare cells.

## Per cell

One row for each cell, or for each part of it. This is the table to start with when comparing groups.
See [how branching is counted](algorithms.md#branching) and
[how size is measured](algorithms.md#size-and-convex-hull).

### Branching

| Measurement | Column | Meaning |
|---|---|---|
| Primary processes | `primary_process_count` | Branches that leave the soma. |
| Branch points | `branch_point_count` | Forks outside the soma. A fork into three or more counts once. |
| First-order processes | `first_order_process_count` | Branches after one fork. |
| Second-order processes | `second_order_process_count` | Branches after two forks. |
| Branch points per primary | `branch_points_per_primary` | Branch points divided by primary processes. Empty if there are no primary processes. |
| Tips | `tip_count` | Branch endings outside the soma. |
| Compartment | `compartment` | [Part of the cell](#compartments) the row describes. |
| Soma zone forks | `soma_zone_fork_count` | Forks left out because they are [inside the soma zone](algorithms.md#the-soma). A check on the data, not a biological measurement. |

### Size

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Cable length | `cable_length_um` | µm | Total length of all branches. |
| 2D hull area | `projected_area_um2` | µm² | Area of the tightest convex outline around the cell in XY, ignoring Z. |
| 3D hull volume | `hull_volume_um3` | µm³ | Volume of the 3D convex hull, the tightest wrapping around the cell. |
| 3D hull surface area | `hull_area_um2` | µm² | Surface area of the 3D convex hull. |
| 3D hull sphericity | `hull_sphericity` | None | How round the hull is. 1 is a perfect sphere, and flatter or longer shapes are lower. |
| Maximum diameter | `max_diameter_um` | µm | Largest straight-line distance between any two points. |
| X extent | `extent_x_um` | µm | Size along X. |
| Y extent | `extent_y_um` | µm | Size along Y. |
| Z extent | `extent_z_um` | µm | Size along Z. |
| Soma to 3D hull centroid | `centroid_distance_um` | µm | Distance from the soma to the middle of the 3D hull. Larger means the cell is more one-sided. |
| Cable density | `cable_density_mm_per_mm3` | mm/mm³ | Cable length divided by 3D hull volume. |

The 3D hull measurements and cable density are empty for a completely flat tracing,
which has no volume. The 2D hull area is still measured.

!!! note "Cells from brain slices: prefer the 2D hull"
    A cell filled in a brain slice is cut off at the slice surfaces, and the tissue
    often shrinks in depth. Z extent, the 3D hull and cable density can then reflect
    the slice as much as the cell. The 2D hull area ignores Z, so it is the safer
    comparison. See [2D or 3D hull](algorithms.md#2d-or-3d-hull).

## Sholl

One row for each cell and each distance from the soma. See
[how crossings are counted](algorithms.md#sholl-analysis).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Radius | `radius_um` | µm | Distance from the soma. |
| Sholl crossings | `crossing_count` | None | Number of times branches cross a sphere of that radius. |
| Compartment | `compartment` | None | [Part of the cell](#compartments) the row describes. |

The plot shows the **mean across cells** at each radius, with its
[standard error](algorithms.md#averages-and-statistics). There is one line for each
compartment, or for each species or folder if there are no compartments. All cells in
a run share the same radii, so a small cell counts as zero beyond its reach.

- Click a name in the legend to hide or show its line.
- To see the plotted means as a table, open the tables panel below the plot and
  choose **Aggregate**. Each line has its own columns.
- To draw one line per cell, open the plot controls and set **Group** to
  **Neuron name**. Clicking a line then selects that cell.

## Radial cable

One row for each cell and each shell, the space between two neighboring spheres
around the soma. See [how cable is divided](algorithms.md#radial-cable-length).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Inner radius | `inner_radius_um` | µm | Where the shell starts. |
| Outer radius | `outer_radius_um` | µm | Where the shell ends. |
| Cable length | `cable_length_um` | µm | Total length of branches inside the shell. |
| Compartment | `compartment` | None | [Part of the cell](#compartments) the row describes. |

The plot shows the mean across cells, as for Sholl.

## Tips

One row for each branch ending. See
[how paths are measured](algorithms.md#tip-path-length).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Terminal path length | `path_length_um` | µm | Distance from the soma to the tip, following the branch. |
| Compartment | `compartment` | None | [Part of the cell](#compartments) the row describes. |

## Angles

One row for each fork that splits into exactly two branches. See
[how angles are measured](algorithms.md#fork-angles).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Local angle | `local_angle_rad` | rad | Angle between the two branches right at the fork. |
| Remote angle | `remote_angle_rad` | rad | Angle between the far ends of the two branches, where each next forks or ends. |
| First daughter compartment | `daughter_a_code` | None | [SWC type](swc-format.md#types) of the first branch. |
| Second daughter compartment | `daughter_b_code` | None | [SWC type](swc-format.md#types) of the second branch. |
| Compartment | `compartment` | None | [Part of the cell](#compartments) the row describes. |
| Root fork | `is_root_fork` | None | Whether this fork is the first point of the tracing. |

Angles are in radians. Multiply by 57.3 for degrees: 1.57 rad is 90°, and 3.14 rad
is 180°.
