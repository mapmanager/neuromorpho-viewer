# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["neurom==4.0.6", "pandas", "matplotlib"]
# ///
"""Compare the package with NeuroM's own functions, and draw the figure in docs/images.

Optional check, outside the build. Every reference value is one call to neurom.get().
Needs Node 22, uv, and the package built with npm run build:

    uv run compare_with_neurom.py FOLDER [FOLDER ...]
"""

import subprocess
import sys
import tempfile
from importlib.metadata import version
from pathlib import Path

import matplotlib.pyplot as plt
import neurom
import numpy as np
import pandas as pd
from morphio import set_maximum_warnings

PACKAGE = Path(__file__).resolve().parent
FIGURE = PACKAGE.parents[1] / "docs" / "images" / "neurom-comparison.png"
# NeuroM reads coordinates in single precision, so tiny differences are expected.
TOLERANCE = 1e-3
COLORS = ("#0369a1", "#ea580c", "#15803d", "#7c3aed")
# NeuroM feature, then the table and column holding ours, and a title.
MEASURES = {
    "total_length": ("cell_morphology", "cable_length_um", "Cable length (µm)"),
    "number_of_forking_points": ("cell_morphology", "branch_point_count", "Branch points"),
    "number_of_leaves": ("cell_morphology", "tip_count", "Tips"),
    "total_height": ("cell_morphology", "extent_y_um", "Y extent (µm)"),
    "sholl_crossings": ("sholl_crossings", "crossing_count", "Sholl crossings"),
    "terminal_path_lengths": ("terminal_path_lengths", "path_length_um", "Tip path length (µm)"),
    "local_bifurcation_angles": ("bifurcation_angles", "local_angle_rad", "Local fork angle (rad)"),
    "remote_bifurcation_angles": ("bifurcation_angles", "remote_angle_rad", "Remote fork angle (rad)"),
}


def measure(folder: Path) -> dict[str, pd.DataFrame]:
    """Run the package's command-line tool and read its tables.

    Args:
        folder: Folder of SWC files.

    Returns:
        Rows for whole cells, keyed by table name and indexed by file.
    """
    with tempfile.TemporaryDirectory() as out:
        # NeuroM has no soma zone, so it is turned off.
        options = ["--out", out, "--soma-zone", "0", "--radial-step", "40"]
        subprocess.run(["node", PACKAGE / "dist" / "cli.js", folder, *options], check=True)
        tables = {path.stem: pd.read_csv(path, index_col="cell_id") for path in Path(out).glob("*.csv")}
    return {name: rows[rows.compartment == "All"] if "compartment" in rows else rows for name, rows in tables.items()}


def compare(folder: Path) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """Pair every value of ours with NeuroM's.

    Tips and forks have no shared names, so their values are sorted within each cell.

    Args:
        folder: Folder of SWC files.

    Returns:
        NeuroM's values and ours, keyed by NeuroM feature.
    """
    tables = measure(folder)
    files = tables["files"]
    pairs: dict[str, tuple[list[float], list[float]]] = {name: ([], []) for name in MEASURES}
    for file, info in files[files.status == "measured"].iterrows():
        cell = neurom.load_morphology(folder / str(file))
        for name, (table, column, _) in MEASURES.items():
            rows = tables[table].loc[[file]] if file in tables[table].index else tables[table].iloc[:0]
            if name == "sholl_crossings":
                center = info[["soma_x_um", "soma_y_um", "soma_z_um"]].to_numpy(float)
                theirs, ours = neurom.get(name, cell, center=center, radii=list(rows.radius_um)), rows[column]
            else:
                theirs, ours = np.sort(np.atleast_1d(neurom.get(name, cell))), np.sort(rows[column])
            if len(theirs) != len(ours):
                sys.exit(f"{file} {name}: NeuroM has {len(theirs)} values and the package {len(ours)}")
            pairs[name][0].extend(theirs)
            pairs[name][1].extend(ours)
    return {name: (np.array(theirs), np.array(ours)) for name, (theirs, ours) in pairs.items()}


def main() -> None:
    """Draw the figure, print the largest differences, and fail if any exceeds the tolerance."""
    folders = [Path(name).resolve() for name in sys.argv[1:]]
    if not folders or len(folders) > len(COLORS):
        sys.exit(f"Usage: uv run compare_with_neurom.py FOLDER [FOLDER ...], up to {len(COLORS)}")
    set_maximum_warnings(0)
    cohorts = [compare(folder) for folder in folders]
    figure, axes = plt.subplots(2, 4, figsize=(13, 7), layout="constrained")
    failed = []
    for axis, (name, (_, _, title)) in zip(axes.flat, MEASURES.items(), strict=True):
        for folder, cohort, color in zip(folders, cohorts, COLORS):
            label = folder.name.replace("nmo_", "PMID ")
            axis.scatter(*cohort[name], s=9, alpha=0.5, linewidths=0, color=color, label=label)
        theirs, ours = np.concatenate([cohort[name] for cohort in cohorts], axis=1)
        difference = np.abs(theirs - ours)
        if not (difference <= TOLERANCE * np.maximum(1, np.abs(theirs))).all():
            failed.append(title)
        summary = f"{len(ours):,} values, largest difference {difference.max():.1g}"
        print(f"{title:26s} {summary}")
        axis.axline((0, 0), slope=1, color="0.5", linewidth=0.8, zorder=0)
        axis.set_title(f"{title}\n{summary}", fontsize=10)
        axis.set_box_aspect(1)
        axis.spines[["top", "right"]].set_visible(False)
    axes.flat[0].legend(frameon=False, fontsize=9, markerscale=2)
    figure.supxlabel(f"NeuroM {version('neurom')}")
    figure.supylabel("This package")
    if failed:
        sys.exit(f"Differences above the tolerance: {', '.join(failed)}")
    figure.savefig(FIGURE, dpi=130)
    print(f"Saved {FIGURE}")


if __name__ == "__main__":
    main()
