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

Every table also carries columns that describe the cell, such as its name,
species, strain and folder. Those come from NeuroMorpho.Org or your files, and are
there for grouping, coloring and filtering. This page covers only the columns the
analysis calculates.

Lengths are in micrometers (µm), assuming the SWC file is in µm. An empty value
means the measurement cannot be made for that cell.

!!! warning "Rows are not always independent"
    In the Tips and Angles tables, a cell with more branches has more rows. Rows
    from the same cell are not independent samples. Average them within each cell
    before you compare groups statistically.

## Per cell

One row for each cell. This is the table to start with when comparing groups.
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
| Soma zone forks | `soma_zone_fork_count` | Forks left out because they are [inside the soma zone](algorithms.md#the-soma). A check on the data, not a biological measurement. |

### Size

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Cable length | `cable_length_um` | µm | Total length of all branches. |
| Hull volume | `hull_volume_um3` | µm³ | Volume of the convex hull, the tightest wrapping around the cell. |
| Hull surface area | `hull_area_um2` | µm² | Surface area of the convex hull. |
| Hull sphericity | `hull_sphericity` | None | How round the hull is. 1 is a perfect sphere, and flatter or longer shapes are lower. |
| Projected XY area | `projected_area_um2` | µm² | Area of the outline around the cell seen from above, along Z. |
| Maximum diameter | `max_diameter_um` | µm | Largest straight-line distance between any two points. |
| X extent | `extent_x_um` | µm | Size along X. |
| Y extent | `extent_y_um` | µm | Size along Y. |
| Z extent | `extent_z_um` | µm | Size along Z. |
| Soma to hull centroid | `centroid_distance_um` | µm | Distance from the soma to the middle of the hull. Larger means the cell is more one-sided. |
| Cable density | `cable_density_mm_per_mm3` | mm/mm³ | Cable length divided by hull volume. |

Hull volume, area, sphericity, soma to hull centroid and cable density are empty
for a completely flat tracing, which has no volume.

!!! note "Thin tissue limits depth"
    Cells filled in a brain slice are cut off at the slice surfaces. Z extent, and
    anything that depends on volume, can reflect slice thickness as much as biology.

## Sholl

One row for each cell and each distance from the soma. See
[how crossings are counted](algorithms.md#sholl-analysis).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Radius | `radius_um` | µm | Distance from the soma. |
| Sholl crossings | `crossing_count` | None | Number of times branches cross a sphere of that radius. |
| SWC compartment | `compartment_code` | None | Type of branch counted. Always empty here, meaning all branches together. |

For a cohort, the plot opens on the **mean across cells** at each radius. All cells
in a run share the same radii, so a small cell counts as zero beyond its reach. To
see every cell, open the plot controls and set **Data level** to **Source rows**.
That also lets you color by species or folder.

![Mean Sholl crossings at each radius, for the Ch+ cells of PMID 39576005](images/sholl.jpg)

## Radial cable

One row for each cell and each shell, the space between two neighboring spheres
around the soma. See [how cable is divided](algorithms.md#radial-cable-length).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Inner radius | `inner_radius_um` | µm | Where the shell starts. |
| Outer radius | `outer_radius_um` | µm | Where the shell ends. |
| Cable length | `cable_length_um` | µm | Total length of branches inside the shell. |
| SWC compartment | `compartment_code` | None | Type of branch measured. Always empty here, meaning all branches together. |

The plot opens on the mean across cells, as for Sholl.

## Tips

One row for each branch ending. See
[how paths are measured](algorithms.md#tip-path-length).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Terminal path length | `path_length_um` | µm | Distance from the soma to the tip, following the branch. |
| SWC compartment | `compartment_code` | None | Type of branch the tip belongs to, as a [number from the SWC file](swc-format.md#types). |

## Angles

One row for each fork that splits into exactly two branches. See
[how angles are measured](algorithms.md#fork-angles).

| Measurement | Column | Units | Meaning |
|---|---|---|---|
| Local angle | `local_angle_rad` | rad | Angle between the two branches right at the fork. |
| Remote angle | `remote_angle_rad` | rad | Angle between the far ends of the two branches, where each next forks or ends. |
| First daughter compartment | `daughter_a_code` | None | [SWC type](swc-format.md#types) of the first branch. |
| Second daughter compartment | `daughter_b_code` | None | [SWC type](swc-format.md#types) of the second branch. |
| Root fork | `is_root_fork` | None | Whether this fork is the first point of the tracing. |

Angles are in radians. Multiply by 57.3 for degrees: 1.57 rad is 90°, and 3.14 rad
is 180°.
