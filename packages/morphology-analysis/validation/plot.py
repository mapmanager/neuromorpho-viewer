# /// script
# requires-python = ">=3.11"
# dependencies = ["pandas", "matplotlib"]
# ///
"""Draw the values saved by compare.py.

Give it the same options as compare.py. Figures go beside the values in
tmp/validation/, except the full reference figures, which go to docs/images:

    uv run plot.py [--draft]
    uv run plot.py --pmid PMID [--draft]
"""

import argparse
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from matplotlib.axes import Axes
from matplotlib.figure import Figure

ROOT = Path(__file__).resolve().parents[3]
RESULTS = ROOT / "tmp" / "validation"
LIBRARIES = ("NeuroM", "NAVis")
COLORS = ("#0369a1", "#ea580c", "#7c3aed")
# Unit, axis scale, and the smallest half-height of the difference strips. Below
# that, differences are rounding and are drawn as flat.
MEASURES = {
    "Cable length": ("µm", "log", 1e-3),
    "Process area": ("µm²", "log", 1e-3),
    "Branch points": ("", "log", 2.5),
    "Tips": ("", "log", 2.5),
    "Maximum branch order": ("", "linear", 2.5),
    "Mean branch length": ("µm", "log", 1e-3),
    "Mean tortuosity": ("", "linear", 1e-3),
    "Partition asymmetry": ("", "linear", 1e-3),
    "Y extent": ("µm", "log", 1e-3),
    # Counts can be 0, which a plain log axis cannot show.
    "Sholl crossings": ("", "symlog", 2.5),
    "Tip path length": ("µm", "log", 1e-3),
    "Local fork angle": ("rad", "linear", 1e-3),
    "Remote fork angle": ("rad", "linear", 1e-3),
}
# End of each file name, then its columns and measures. The first holds one value per
# cell, and the second many.
FIGURES = {
    "per-cell": (3, list(MEASURES)[:9]),
    "sholl-tips-angles": (2, list(MEASURES)[9:]),
}


def draw_agreement(axis: Axes, rows: pd.DataFrame, scale: str, colors: dict[str, str]) -> None:
    """Plot both libraries against the package, with the line of equality.

    Args:
        axis: Where to draw.
        rows: Rows for one measure.
        scale: Matplotlib scale for both axes.
        colors: Color of each paper.
    """
    for library, marker in zip(LIBRARIES, ("o", "x")):
        for pmid, color in colors.items():
            part = rows[(rows.library == library) & (rows.pmid == pmid)]
            width = 0.8 if marker == "x" else 0
            axis.scatter(part.ours, part.theirs, s=16, marker=marker, color=color, alpha=0.5, linewidths=width)
    options = {"linthresh": 1} if scale == "symlog" else {}
    axis.set_xscale(scale, **options)
    axis.set_yscale(scale, **options)
    low, high = rows[["ours", "theirs"]].min().min(), rows[["ours", "theirs"]].max().max()
    limits = (low / 1.3, high * 1.3) if scale == "log" else (low - 0.1, high * 1.3 if scale == "symlog" else high + 0.1)
    axis.set(xlim=limits, ylim=limits)
    axis.plot(limits, limits, color="0.5", linewidth=0.8, zorder=0)


def draw_difference(axis: Axes, rows: pd.DataFrame, library: str, limit: float, colors: dict[str, str]) -> None:
    """Plot one library's value minus the package's.

    Args:
        axis: Where to draw.
        rows: Rows for one measure and library.
        library: Name for the axis label.
        limit: Half-height of the strip.
        colors: Color of each paper.
    """
    axis.set_ylabel(f"{library}\n− ours", fontsize=8)
    axis.set_ylim(-limit, limit)
    if rows.empty:
        axis.set_yticks([])
        axis.text(0.5, 0.5, f"Not in {library}", transform=axis.transAxes, ha="center", va="center", fontsize=9)
        return
    axis.scatter(rows.ours, rows.difference, s=9, color=rows.pmid.map(colors), alpha=0.6, linewidths=0)
    axis.axhline(0, color="0.5", linewidth=0.8, zorder=0)
    differ, count = rows.differs.sum(), len(rows)
    note = f"{differ:,} of {count:,} differ" if differ else f"{count:,} values, largest {rows.difference.abs().max():.1g}"
    axis.set_title(note, fontsize=8, color="0.3", loc="right", pad=2)


def draw_figure(rows: pd.DataFrame, columns: int, measures: list[str], colors: dict[str, str]) -> Figure:
    """Draw one block per measure: agreement, then each library's difference.

    Args:
        rows: Every value saved by compare.py.
        columns: Blocks in each row of the figure.
        measures: Measures to draw, filling every row.
        colors: Color of each paper.

    Returns:
        The figure.
    """
    height = len(measures) // columns
    figure = plt.figure(figsize=(3.7 * columns, 6 * height), layout="constrained")
    blocks = figure.subfigures(height, columns, hspace=0.03).flat
    for block, measure in zip(blocks, measures, strict=True):
        unit, scale, smallest = MEASURES[measure]
        part = rows[rows.measure == measure]
        # Both strips share one height, so the libraries can be compared by eye.
        limit = max(smallest, 1.2 * part.difference.abs().max())
        axes = block.subplots(3, 1, sharex=True, height_ratios=[3, 1, 1])
        axes[0].set_title(f"{measure} ({unit})" if unit else measure, fontsize=11)
        draw_agreement(axes[0], part, scale, colors)
        for axis, library in zip(axes[1:], LIBRARIES):
            draw_difference(axis, part[part.library == library], library, limit, colors)
        axes[0].set_ylabel("NeuroM ●  NAVis ×", fontsize=8)
        axes[2].set_xlabel("This package", fontsize=8)
        for axis in axes:
            axis.spines[["top", "right"]].set_visible(False)
            axis.tick_params(labelsize=8)
    dots = [plt.Line2D([], [], marker="o", linestyle="", color=color) for color in colors.values()]
    cells = rows.groupby("pmid").file.nunique()
    labels = [f"PMID {pmid} ({cells[pmid]} cells)" for pmid in colors]
    figure.legend(dots, labels, loc="outside upper center", ncols=len(colors), frameon=False, fontsize=10)
    return figure


def main() -> None:
    """Draw both figures from the saved values."""
    parser = argparse.ArgumentParser(description="Draw the values saved by compare.py.")
    parser.add_argument("--pmid", help="draw this paper instead of the reference papers")
    parser.add_argument("--draft", action="store_true", help="draw the draft values")
    options = parser.parse_args()
    folder = RESULTS / (f"pmid_{options.pmid}" if options.pmid else "reference")
    values = folder / f"{'draft' if options.draft else 'full'}.csv"
    if not values.exists():
        sys.exit(f"{values} is missing. Run compare.py first, with the same options.")
    rows = pd.read_csv(values, dtype={"pmid": str}, keep_default_na=False)
    colors = dict(zip(rows.pmid.unique(), COLORS))

    is_docs_figure = not options.pmid and not options.draft
    for name, (columns, measures) in FIGURES.items():
        path = ROOT / "docs" / "images" / f"validation-{name}.png" if is_docs_figure else folder / f"{values.stem}-{name}.png"
        draw_figure(rows, columns, measures, colors).savefig(path, dpi=110)
        print(f"Saved {path}")


if __name__ == "__main__":
    main()
