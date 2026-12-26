# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy"]
# ///
"""Compare the package's per-cell table with an independent NumPy/SciPy calculation.

Optional check, outside the build. Needs Node 22 and uv:

    uv run compare_with_scipy.py /path/to/swc-directory
"""

import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import ConvexHull, QhullError
from scipy.spatial.distance import pdist

SOMA_ZONE_UM = 5.0
RELATIVE_TOLERANCE = 1e-9


def measure(path: Path, codes: list[int] | None) -> dict[str, float | None]:
    """Measure one SWC file with the package's documented soma rules.

    Args:
        path: SWC file with one root.
        codes: SWC types to measure as if other neurites were absent, or None for all.

    Returns:
        Values keyed by the package's column names. 3D hull values are None when flat.
    """
    samples = np.loadtxt(path, comments="#", ndmin=2)
    ids = samples[:, 0].astype(int)
    kind = dict(zip(ids, samples[:, 1].astype(int)))
    point = dict(zip(ids, samples[:, 2:5]))
    parent = dict(zip(ids, samples[:, 6].astype(int)))
    children: dict[int, list[int]] = defaultdict(list)
    for child in ids:
        children[parent[child]].append(child)
    root = children[-1][0]

    soma = {i for i in ids if kind[i] == 1}
    has_soma = bool(soma)
    center = np.mean([point[i] for i in soma], axis=0) if has_soma else point[root]
    if not has_soma:
        # Walk outward from the root while samples stay inside the soma zone.
        stack = [root]
        while stack:
            node = stack.pop()
            soma.add(node)
            stack += [c for c in children[node] if np.linalg.norm(point[c] - point[root]) <= SOMA_ZONE_UM]

    neurites = {i for i in ids if kind[i] != 1 and (codes is None or kind[i] in codes)}
    # Walk every process outward, adding one order at each fork. A compartment's
    # processes start at the soma or where they leave another compartment.
    starts = [i for i in neurites - soma if i == root or parent[i] in soma or parent[i] not in neurites]
    by_order: dict[int, int] = defaultdict(int, {0: len(starts)})
    forks = tips = 0
    stack = [(i, 0) for i in starts]
    while stack:
        node, order = stack.pop()
        following = [c for c in children[node] if c in neurites]
        tips += not any(kind[c] != 1 for c in children[node])
        if len(following) > 1:
            forks += 1
            order += 1
            by_order[order] += len(following)
        stack += [(c, order) for c in following]

    # Leave out soma edges and the lines joining soma points to neurites.
    cable = sum(
        np.linalg.norm(point[i] - point[parent[i]])
        for i in ids
        if i in neurites and i != root and kind[parent[i]] != 1
    )
    cloud = np.array([point[i] for i in ids if i in neurites] + [center])
    result: dict[str, float | None] = {
        "primary_process_count": len(starts),
        "branch_point_count": forks,
        "first_order_process_count": by_order[1],
        "second_order_process_count": by_order[2],
        "tip_count": tips,
        "soma_zone_fork_count": 0 if has_soma else sum(sum(c in neurites for c in children[i]) > 1 for i in soma),
        "cable_length_um": cable,
        "extent_x_um": np.ptp(cloud[:, 0]),
        "extent_y_um": np.ptp(cloud[:, 1]),
        "extent_z_um": np.ptp(cloud[:, 2]),
    }
    hull_columns = (
        "hull_volume_um3", "hull_area_um2", "hull_sphericity",
        "centroid_distance_um", "cable_density_mm_per_mm3",
    )
    try:
        result["projected_area_um2"] = ConvexHull(cloud[:, :2]).volume
        hull = ConvexHull(cloud)
    except QhullError:
        return result | dict.fromkeys(hull_columns)
    # Split the hull into tetrahedra around one interior point to find its center of mass.
    inside = cloud[hull.vertices].mean(axis=0)
    faces = cloud[hull.simplices]
    a, b, c = (faces - inside).transpose(1, 0, 2)
    weights = np.abs(np.einsum("ij,ij->i", a, np.cross(b, c)))
    centroid = np.average((faces.sum(axis=1) + inside) / 4, axis=0, weights=weights)
    values = (
        hull.volume, hull.area,
        np.pi ** (1 / 3) * (6 * hull.volume) ** (2 / 3) / hull.area,
        np.linalg.norm(centroid - center), cable / hull.volume * 1e6,
    )
    return result | dict(zip(hull_columns, values)) | {"max_diameter_um": pdist(cloud[hull.vertices]).max()}


def main() -> None:
    """Print the largest difference per column and exit with an error if any exceeds the tolerance."""
    if len(sys.argv) != 2:
        sys.exit("Usage: uv run compare_with_scipy.py /path/to/swc-directory")
    directory = Path(sys.argv[1]).resolve()
    script = Path(__file__).with_name("print-cells.mjs")
    command = ["node", "--experimental-strip-types", "--no-warnings", str(script), str(directory)]
    rows = json.loads(subprocess.run(command, check=True, capture_output=True, text=True).stdout)
    worst: dict[str, float] = {}
    mismatches: list[str] = []
    for row in rows:
        for column, expected in measure(directory / row["cell_id"], row["codes"]).items():
            actual = row[column]
            if actual is None or expected is None:
                difference = 0.0 if actual is expected else float("inf")
            else:
                difference = abs(actual - expected) / max(1.0, abs(expected))
            worst[column] = max(worst.get(column, 0.0), difference)
            if difference > RELATIVE_TOLERANCE:
                mismatches.append(f"{row['cell_id']} {row['compartment']} {column}: package {actual}, SciPy {expected}")
    parts = sorted({row["compartment"] for row in rows})
    print(f"{len({row['cell_id'] for row in rows})} cells, {len(rows)} rows: {', '.join(parts)}")
    for column, difference in worst.items():
        print(f"{column:28s} {difference:.1e}")
    if mismatches or not rows:
        sys.exit("\n".join(mismatches) or "No SWC files found.")
    print("All columns agree.")


if __name__ == "__main__":
    main()
