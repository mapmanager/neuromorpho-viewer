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
from scipy.optimize import least_squares
from scipy.spatial import ConvexHull, QhullError
from scipy.spatial.distance import pdist

SOMA_ZONE_UM = 5.0
RELATIVE_TOLERANCE = 1e-9
# Root angles are sampled here at this spacing in µm, but exact in the package.
ROOT_ANGLE_STEP_UM = 0.02
LOOSER_TOLERANCES = {"mean_root_angle_rad": 1e-3, "centripetal_bias": 1e-2}


def root_angles(starts: np.ndarray, ends: np.ndarray) -> tuple[float, float]:
    """Mean root angle and centripetal bias, by sampling as the TREES Toolbox does.

    Args:
        starts: Start of each segment relative to the soma center, one row each.
        ends: End of each segment.

    Returns:
        Mean angle in radians, and the bias fitted to a histogram of 24 bins.
    """
    lengths = np.linalg.norm(ends - starts, axis=1)
    counts = np.maximum(1, np.ceil(lengths / ROOT_ANGLE_STEP_UM)).astype(int)
    segment = np.repeat(np.arange(len(lengths)), counts)
    within = (np.arange(counts.sum()) - np.repeat(np.cumsum(counts) - counts, counts) + 0.5) / counts[segment]
    direction = (ends - starts)[segment]
    position = starts[segment] + within[:, None] * direction
    cosine = np.einsum("ij,ij->i", direction, position)
    sine = np.linalg.norm(np.cross(direction, position), axis=1)
    angles, weights = np.arctan2(sine, cosine), (lengths / counts)[segment]
    histogram, edges = np.histogram(angles, bins=24, range=(0, np.pi), weights=weights)
    x = (edges[1:] + edges[:-1]) / 2
    histogram = histogram / np.trapezoid(histogram, x)

    def error(bias: np.ndarray) -> np.ndarray:
        k = bias[0] if abs(bias[0]) > 1e-9 else 1e-9
        # k sin(x) exp(k cos(x)) / (2 sinh(k)), written to avoid overflow.
        return abs(k) * np.sin(x) * np.exp(k * np.cos(x) - abs(k)) / -np.expm1(-2 * abs(k)) - histogram

    # The fit can stop at a poor answer, so try several starting values, including TREES's 2.
    fits = [least_squares(error, start, xtol=1e-12, ftol=1e-12, gtol=1e-12) for start in (-20, -2, 0.1, 2, 20, 100)]
    return float(np.average(angles, weights=weights)), float(min(fits, key=lambda fit: fit.cost).x[0])


def branch_shape(
    starts: list[int], following: dict[int, list[int]], first: dict[int, int], point: dict[int, np.ndarray]
) -> dict[str, float | None]:
    """Measure branches between forks, one whole branch at a time.

    Args:
        starts: First sample of each process.
        following: Next samples of each sample.
        first: Sample where the cable of each process begins: its start, or the sample before it.
        point: Position of each sample.

    Returns:
        Maximum order, mean branch length and tortuosity, and partition asymmetry.
    """
    lengths, ratios, asymmetries, deepest = [], [], [], None
    # Each entry is a branch: its order, and its samples so far.
    stack = [(0, [first[start], start] if first[start] != start else [start]) for start in starts]
    endings: dict[int, int] = {}
    order_seen = []
    while stack:
        order, path = stack.pop()
        deepest = max(deepest or 0, order)
        while len(following[path[-1]]) == 1:
            path.append(following[path[-1]][0])
        line = np.array([point[i] for i in path])
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        span = np.linalg.norm(line[-1] - line[0])
        lengths += [length] if length > 0 else []
        ratios += [length / span] if span > 0 else []
        end = path[-1]
        order_seen.append(end)
        stack += [(order + 1, [end, child]) for child in following[end]]

    def next_end(node: int) -> int:
        """Follow one branch to the fork or tip at its end."""
        while len(following[node]) == 1:
            node = following[node][0]
        return node

    for end in reversed(order_seen):
        counts = [endings[next_end(child)] for child in following[end]]
        endings[end] = sum(counts) or 1
        if len(counts) == 2:
            asymmetries.append(abs(counts[0] - counts[1]) / max(1, sum(counts) - 2))
    return {
        "max_branch_order": deepest,
        "mean_branch_length_um": np.mean(lengths) if lengths else None,
        "mean_tortuosity": np.mean(ratios) if ratios else None,
        "partition_asymmetry": np.mean(asymmetries) if asymmetries else None,
    }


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
    radius = dict(zip(ids, samples[:, 5]))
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
    edges = [(parent[i], i) for i in ids if i in neurites and i != root and kind[parent[i]] != 1]
    cable = sum(np.linalg.norm(point[b] - point[a]) for a, b in edges)
    area = sum(
        np.pi * (radius[a] + radius[b]) * np.sqrt(np.sum((point[b] - point[a]) ** 2) + (radius[b] - radius[a]) ** 2)
        for a, b in edges
    )
    ends = [np.array([point[end] - center for end in side]) for side in zip(*edges)]
    mean_angle, bias = root_angles(*ends) if cable else (None, None)
    following = {i: [c for c in children[i] if c in neurites] for i in neurites}
    first = {i: i if i == root or kind[parent[i]] == 1 else parent[i] for i in starts}
    cloud = np.array([point[i] for i in ids if i in neurites] + [center])
    result: dict[str, float | None] = {
        "primary_process_count": len(starts),
        "branch_point_count": forks,
        "first_order_process_count": by_order[1],
        "second_order_process_count": by_order[2],
        "tip_count": tips,
        **branch_shape(starts, following, first, point),
        "soma_zone_fork_count": 0 if has_soma else sum(sum(c in neurites for c in children[i]) > 1 for i in soma),
        "cable_length_um": cable,
        "cable_length_per_primary_um": cable / len(starts) if starts else None,
        "process_area_um2": None if edges and not any(radius[i] for edge in edges for i in edge) else area,
        "mean_root_angle_rad": mean_angle,
        "centripetal_bias": bias,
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
            if difference > LOOSER_TOLERANCES.get(column, RELATIVE_TOLERANCE):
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
