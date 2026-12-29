# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["neurom==4.0.6", "navis==2.0.0", "pandas"]
# ///
"""Compare the package with NeuroM and NAVis, using their own functions.

Optional check, outside the build. README.md in this folder has the full recipe.
Compares the reference papers listed in REFERENCE_PAPERS, or one other paper:

    uv run compare.py [--draft]
    uv run compare.py --pmid PMID [--sholl-step UM] [--draft]

Downloads missing papers to tmp/nmo_<PMID>/ and writes every pair of values to
tmp/validation/, where plot.py reads them. SWC files are never edited or left out.
Three choices make the comparison fair:

- Our soma zone is set to 0, because neither library has one (run_package).
- NAVis measures each cell without its soma points, as we do (with_navis).
- Sholl counts stop one sphere past each cell's last crossing (compare_cell).
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import morphio
import navis
import neurom
import numpy as np
import pandas as pd

PACKAGE = Path(__file__).resolve().parents[1]
ROOT = PACKAGE.parents[1]
DATA = ROOT / "tmp"
# The papers behind the figures in the docs, by PMID, and the Sholl step for each in
# µm. The last holds microglia, which are far smaller than neurons.
REFERENCE_PAPERS = {"39576005": 40, "32463356": 40, "25980955": 5}
# A cell reaching this many times further than its paper's median is worth checking.
FAR_REACH = 10
# --draft measures about this many cells of each paper, evenly spaced through it.
DRAFT_CELLS = 40
# NeuroM reads coordinates, and NAVis adds up path lengths, in single precision.
TOLERANCE = 1e-3
CENTER = ["soma_x_um", "soma_y_um", "soma_z_um"]
# Measure, then the table and column holding ours.
OURS = {
    "Cable length": ("cell_morphology", "cable_length_um"),
    "Process area": ("cell_morphology", "process_area_um2"),
    "Branch points": ("cell_morphology", "branch_point_count"),
    "Tips": ("cell_morphology", "tip_count"),
    "Maximum branch order": ("cell_morphology", "max_branch_order"),
    "Mean branch length": ("cell_morphology", "mean_branch_length_um"),
    "Mean tortuosity": ("cell_morphology", "mean_tortuosity"),
    "Partition asymmetry": ("cell_morphology", "partition_asymmetry"),
    "Y extent": ("cell_morphology", "extent_y_um"),
    "Sholl crossings": ("sholl_crossings", "crossing_count"),
    "Tip path length": ("terminal_path_lengths", "path_length_um"),
    "Local fork angle": ("bifurcation_angles", "local_angle_rad"),
    "Remote fork angle": ("bifurcation_angles", "remote_angle_rad"),
}
Values = dict[str, np.ndarray]


def download(pmid: str) -> Path:
    """Download a paper's cells, unless they are all here already.

    Args:
        pmid: Paper to download.

    Returns:
        Folder of SWC files.
    """
    folder = DATA / f"nmo_{pmid}"
    metadata = folder / "metadata.json"
    expected = {cell["neuron_name"] for cell in json.loads(metadata.read_text())} if metadata.exists() else set()
    if expected and len(list(folder.glob("*.swc"))) >= len(expected):
        return folder
    # The fetch script says what went wrong. It skips cells it already has.
    if subprocess.run(["uv", "run", ROOT / "fetch_neuromorpho.py", pmid], check=False).returncode:
        sys.exit(f"Could not download PMID {pmid}")
    return folder


def run_package(folder: Path, sholl_step: float) -> dict[str, pd.DataFrame]:
    """Run the package's command-line tool and read its tables.

    Args:
        folder: Folder of SWC files.
        sholl_step: Spacing of the Sholl spheres, in µm.

    Returns:
        Rows for whole cells, keyed by table name and indexed by file.
    """
    with tempfile.TemporaryDirectory() as out:
        # Neither library has a soma zone, so it is turned off.
        options = ["--out", out, "--soma-zone", "0", "--radial-step", str(sholl_step)]
        subprocess.run(["node", PACKAGE / "dist" / "cli.js", folder, *options], check=True, stdout=subprocess.DEVNULL)
        tables = {path.stem: pd.read_csv(path, index_col="cell_id") for path in Path(out).glob("*.csv")}
    return {name: rows[rows.compartment == "All"] if "compartment" in rows else rows for name, rows in tables.items()}


def with_neurom(path: Path, center: list[float], radii: list[float]) -> tuple[Values, Values]:
    """Measure one cell with NeuroM.

    Args:
        path: SWC file.
        center: Center of the Sholl spheres, in µm.
        radii: Radii of the Sholl spheres, in µm.

    Returns:
        Values keyed by measure, and the branch means without branches that have no length.
    """
    cell = neurom.load_morphology(path)
    lengths, tortuosities = (np.array(neurom.get(name, cell)) for name in ("section_lengths", "section_tortuosity"))
    has_length = lengths > 0
    without_empty = {
        "Mean branch length": lengths[has_length].mean(), "Mean tortuosity": tortuosities[has_length].mean(),
    }
    return {
        "Cable length": neurom.get("total_length", cell),
        "Process area": neurom.get("total_area", cell),
        "Branch points": neurom.get("number_of_forking_points", cell),
        "Tips": neurom.get("number_of_leaves", cell),
        "Maximum branch order": np.max(neurom.get("section_branch_orders", cell)),
        "Mean branch length": lengths.mean(),
        "Mean tortuosity": tortuosities.mean(),
        # The measure of Van Pelt et al. (1992), as ours. NeuroM's default is a variant of it.
        "Partition asymmetry": np.mean(neurom.get("partition_asymmetry", cell, method="uylings")),
        "Y extent": neurom.get("total_height", cell),
        "Sholl crossings": neurom.get("sholl_crossings", cell, center=np.array(center), radii=radii),
        "Tip path length": neurom.get("terminal_path_lengths", cell),
        "Local fork angle": neurom.get("local_bifurcation_angles", cell),
        "Remote fork angle": neurom.get("remote_bifurcation_angles", cell),
    }, without_empty


def with_navis(path: Path, center: list[float], radii: list[float]) -> tuple[Values, np.ndarray]:
    """Measure one cell with NAVis, which lacks some of the measures.

    Args:
        path: SWC file.
        center: Center of the Sholl spheres, in µm.
        radii: Radii of the Sholl spheres, in µm.

    Returns:
        Values keyed by measure, and the first point of each tree.
    """
    cell = navis.read_swc(path, precision=64, parallel=False)
    # NAVis counts soma points as part of the tree. The package leaves them out.
    cell = navis.subset_neuron(cell, cell.nodes.node_id[cell.nodes.label.astype(str) != "1"])
    distances = navis.dist_to_root(cell, weight="weight")
    # NAVis treats radii as the edges of shells, so the first shell needs an inner edge.
    sholl = navis.sholl_analysis(cell, radii=[0, *radii], center=center)
    segments = navis.segment_analysis(cell)
    return {
        "Cable length": cell.cable_length,
        "Process area": cell.surface_area,
        "Branch points": cell.n_branches,
        "Tips": cell.n_leafs,
        "Mean branch length": segments.length.mean(),
        "Mean tortuosity": segments.tortuosity.mean(),
        "Y extent": cell.extents[1],
        "Sholl crossings": sholl.intersections,
        "Tip path length": [distances[tip] for tip in cell.nodes.node_id[cell.nodes.type == "end"]],
        "Local fork angle": navis.branch_angles(cell, degrees=False).branch_angle,
    }, np.atleast_1d(cell.root)


def pair(ours: Values, theirs: Values) -> pd.DataFrame:
    """Put our values beside a library's.

    Tips and forks have no names shared by all three, so they are paired in sorted order.

    Args:
        ours: Our values keyed by measure.
        theirs: The library's values, for the measures it has.

    Returns:
        One row per value: measure, ours, theirs.

    Raises:
        ValueError: The library has a different number of values.
    """
    frames = []
    for measure, values in theirs.items():
        a, b = np.atleast_1d(ours[measure]).astype(float), np.atleast_1d(values).astype(float)
        if len(a) != len(b):
            raise ValueError(f"{measure}: {len(a)} values from the package and {len(b)} from the library")
        if measure != "Sholl crossings":
            a, b = np.sort(a), np.sort(b)
        frames.append(pd.DataFrame({"measure": measure, "ours": a, "theirs": b}))
    return pd.concat(frames)


def compare_cell(path: Path, info: pd.Series, tables: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Compare one cell with both libraries.

    Args:
        path: SWC file.
        info: The cell's row of the files table.
        tables: This cell's rows of every table.

    Returns:
        One row per value and library. `reason` names a known difference in definition.
    """
    # Every cell is given spheres out to the largest cell of its paper. Beyond the first
    # sphere outside this one, all counts are 0 and would only pad the agreement. One
    # file, GP-III-3-1-PY_C12 of PMID 25980955, has its soma about 1,690 µm in Z from all
    # its processes, probably an error in the file. It is kept, but would otherwise give
    # the other 591 cells, about 40 µm tall, some 330 zeros each.
    sholl = tables["sholl_crossings"]
    outermost = sholl.radius_um[sholl.crossing_count > 0].max()
    beyond = sholl.radius_um[~(sholl.radius_um <= outermost)].min()
    tables = {**tables, "sholl_crossings": sholl[~(sholl.radius_um > beyond)]}
    ours = {measure: tables[table][column].to_numpy() for measure, (table, column) in OURS.items()}
    center, radii = info[CENTER].astype(float).tolist(), tables["sholl_crossings"].radius_um.tolist()
    theirs, first_points = with_navis(path, center, radii)
    forks = tables["bifurcation_angles"].fork_node_id
    # NAVis does not count a fork at the first point of a tree, or measure its angle.
    at_first = forks.isin(first_points).to_numpy()
    navis_rows = pair({**ours, "Local fork angle": ours["Local fork angle"][~at_first]}, theirs)
    missing = navis_rows.ours - navis_rows.theirs
    first_fork = (navis_rows.measure == "Branch points") & (missing > 0) & (missing == forks[at_first].nunique())
    theirs, without_empty = with_neurom(path, center, radii)
    neurom_rows = pair(ours, theirs).assign(library="NeuroM", reason="")
    # A fork at the first point of a process has no branch before it. NeuroM averages in
    # one of length 0. The reason is given only if leaving that out removes the difference.
    for measure, value in without_empty.items():
        row = neurom_rows.measure == measure
        same = np.isclose(neurom_rows.ours[row], value, rtol=TOLERANCE, atol=0)
        if same.all() and not np.isclose(theirs[measure], value, rtol=1e-9):
            neurom_rows.loc[row, "reason"] = "branch without length"
    rows = pd.concat([
        neurom_rows,
        navis_rows.assign(library="NAVis", reason=np.where(first_fork, "fork at first point", "")),
    ], ignore_index=True)
    # Both libraries test only the ends of a segment, so they miss one that enters and
    # leaves a sphere (or leaves and re-enters): always two crossings at a time.
    missing = rows.ours - rows.theirs
    rows.loc[(rows.measure == "Sholl crossings") & (missing > 0) & (missing % 2 == 0), "reason"] = "segment crosses twice"
    return rows


def compare_paper(pmid: str, sholl_step: float, draft: bool) -> tuple[pd.DataFrame, list[str]]:
    """Compare the cells of one paper, downloading it first if needed.

    Args:
        pmid: Paper to compare.
        sholl_step: Spacing of the Sholl spheres, in µm.
        draft: Measure only an evenly spaced sample.

    Returns:
        One row per value and library, and a message for each cell that could not be compared.
    """
    folder = download(pmid)
    tables = run_package(folder, sholl_step)
    sholl = tables["sholl_crossings"]
    reach = sholl[sholl.crossing_count > 0].groupby(level=0).radius_um.max()
    for file, radius in reach[reach > FAR_REACH * reach.median()].items():
        print(f"Check {file}: it reaches {radius:g} µm from the soma, and the median cell {reach.median():g} µm")
    files = tables["files"]
    files = files[files.status == "measured"]
    if draft:
        files = files.iloc[:: -(-len(files) // DRAFT_CELLS)]
    print(f"PMID {pmid}: comparing {len(files)} cells")
    results, failures = [], []
    for file, info in files.iterrows():
        cell = {name: rows[rows.index == file] for name, rows in tables.items()}
        try:
            results.append(compare_cell(folder / str(file), info, cell).assign(pmid=pmid, file=file))
        except Exception as error:  # noqa: BLE001 - each library raises its own kinds. All are reported.
            failures.append(f"PMID {pmid} {file}: {error}")
    return pd.concat(results) if results else pd.DataFrame(), failures


def main() -> None:
    """Save every pair of values, print a summary, and fail if a difference is unexplained."""
    parser = argparse.ArgumentParser(description="Compare the package with NeuroM and NAVis.")
    parser.add_argument("--pmid", help="compare this paper instead of the reference papers")
    parser.add_argument("--sholl-step", type=float, default=10, help="Sholl step for --pmid, in µm (default 10)")
    parser.add_argument("--draft", action="store_true", help=f"compare about {DRAFT_CELLS} cells of each paper")
    options = parser.parse_args()
    if options.pmid and not options.pmid.isdigit():
        parser.error("--pmid must be a number")
    morphio.set_maximum_warnings(0)
    navis.set_pbars(hide=True)
    navis.set_loggers("ERROR")

    papers = {options.pmid: options.sholl_step} if options.pmid else REFERENCE_PAPERS
    compared = [compare_paper(pmid, step, options.draft) for pmid, step in papers.items()]
    failures = [message for _, messages in compared for message in messages]
    rows = pd.concat([paper for paper, _ in compared])
    if rows.empty:
        sys.exit("\n".join(["No cell could be compared:", *failures]))
    rows["difference"] = rows.theirs - rows.ours
    rows["differs"] = rows.difference.abs() > TOLERANCE * rows.ours.abs().clip(lower=1)
    folder = DATA / "validation" / (f"pmid_{options.pmid}" if options.pmid else "reference")
    folder.mkdir(parents=True, exist_ok=True)
    out = folder / f"{'draft' if options.draft else 'full'}.csv"
    rows.to_csv(out, index=False)
    rows["explained"] = rows.differs & (rows.reason != "")
    summary = rows.groupby(["measure", "library"], sort=False)
    counts = summary.agg(values=("ours", "size"), largest=("difference", lambda values: values.abs().max()),
                         differ=("differs", "sum"), explained=("explained", "sum"))
    print(counts.to_string(float_format="{:.2g}".format))
    print(f"Saved {out}")
    unexplained = rows[rows.differs & ~rows.explained]
    if len(unexplained):
        failures.append(f"Unexplained differences:\n{unexplained.to_string(index=False)}")
    if failures:
        sys.exit("\n".join(failures))


if __name__ == "__main__":
    main()
