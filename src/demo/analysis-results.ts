/** Present named analysis datasets in the optional NicePool Custom Element. */
import type { ColumnSchema, TableId, TableValue } from "../../packages/morphology-analysis/src/index.ts";
import { CHOLINERGIC_COLUMN, hasCholinergicLabels } from "../neuromorpho/cholinergic.ts";
import { errorMessage, type AnalysisRun } from "./analysis-run.ts";

/** One table of one run. */
type AnalysisView = { run: AnalysisRun; tableId: TableId };

/** Subset of NicePool plot settings used by the starting plots. */
type PlotOverrides = {
  plotType: "scatter" | "box" | "histogram";
  xColumn?: string;
  yColumn?: string;
  groupColumn?: string;
  colorColumn?: string;
  swarmGroupOffset?: number;
  dataLevel?: "source" | "aggregate";
  preFilters?: Record<string, string>;
};

type Preset = { name: string; layout: "1x1" | "2x2"; plots: PlotOverrides[] };

/** Presets offered for one table. The first one opens. */
type TablePlots = {
  presets: Preset[];
  /** Column whose values are averaged across cells when a cohort is plotted. */
  averageBy?: string;
};

/** Catalog columns added to every analysis row. */
const catalogColumns = ["neuron_id", "neuron_name", "species", "strain", CHOLINERGIC_COLUMN, "folder"] as const;
/** Catalog columns offered as one-value filters above the plots. */
const filterColumns: readonly string[] = ["species", CHOLINERGIC_COLUMN, "folder"];
/** Group column in the plots below. Files without a species are grouped by folder instead. */
const GROUP = "species";

const boxBySpecies = (yColumn: string): PlotOverrides =>
  ({ plotType: "box", yColumn, groupColumn: GROUP, colorColumn: GROUP, swarmGroupOffset: 0 });
const scatterBySpecies = (xColumn: string, yColumn: string): PlotOverrides =>
  ({ plotType: "scatter", xColumn, yColumn, colorColumn: GROUP });

/** How each table opens. */
const tablePlots: Record<TableId, TablePlots> = {
  cell_morphology: { presets: [
    { name: "Branching", layout: "2x2", plots: [
      "branch_point_count", "second_order_process_count", "branch_points_per_primary", "hull_volume_um3",
    ].map(boxBySpecies) },
    { name: "Convex hull", layout: "2x2", plots: [
      "hull_volume_um3", "projected_area_um2", "hull_sphericity", "cable_density_mm_per_mm3",
    ].map(boxBySpecies) },
    { name: "Size relationships", layout: "2x2", plots: [
      scatterBySpecies("cable_length_um", "hull_volume_um3"),
      scatterBySpecies("max_diameter_um", "hull_sphericity"),
      scatterBySpecies("extent_z_um", "hull_sphericity"),
      boxBySpecies("centroid_distance_um"),
    ] },
  ] },
  sholl_crossings: { averageBy: "radius_um", presets: [
    { name: "Sholl", layout: "1x1", plots: [{ plotType: "scatter", xColumn: "radius_um", yColumn: "crossing_count" }] },
  ] },
  radial_cable_length: { averageBy: "outer_radius_um", presets: [
    { name: "Radial cable", layout: "1x1", plots: [{ plotType: "scatter", xColumn: "outer_radius_um", yColumn: "cable_length_um" }] },
  ] },
  terminal_path_lengths: { presets: [{ name: "Tips", layout: "1x1", plots: [boxBySpecies("path_length_um")] }] },
  bifurcation_angles: { presets: [{ name: "Angles", layout: "1x1", plots: [boxBySpecies("local_angle_rad")] }] },
};

type NicePoolSelection = { primaryRowId: string | null; selectedRowIds: readonly string[] };

interface NicePoolElement extends HTMLElement {
  initializeData(
    dataset: {
      rows: readonly Readonly<Record<string, TableValue>>[];
      rowIdColumn: string;
      schema: readonly Pick<ColumnSchema, "name" | "type" | "axis_label" | "category" | "categorical">[];
      preFilterColumns: readonly string[];
      aggregation?: { groupByColumn: string; preserveColumns: readonly string[] };
    },
    presets: readonly {
      name: string;
      state: { layout: Preset["layout"]; activePlotIndex: number; plots: readonly PlotOverrides[] };
    }[],
    defaultPresetName: string,
  ): void;
  getSelection(): NicePoolSelection;
  setSelection(selection: NicePoolSelection): void;
  setControlsCollapsed(collapsed: boolean): void;
  setTablesCollapsed(collapsed: boolean): void;
  setShowPresetEditing(visible: boolean): void;
  setTheme(theme: "dark" | "light"): void;
}

// MWC's own breakpoint uses the window width, which is wider than an embedded pane.
function fitControlsToPane(plot: NicePoolElement): void {
  const style = document.createElement("style");
  style.textContent = `
    @container (max-width: 700px) {
      .nicepool-shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; }
      .nicepool-controls { grid-row: 1; height: auto; max-height: 10rem; }
      .nicepool-controls-collapsed, .nicepool-splitter-vertical { display: none; }
      .nicepool-plot-region { grid-row: 2; }
      .nicepool-footer { grid-row: 3; }
    }
  `;
  plot.shadowRoot?.append(style);
}

/** Catalog columns to plot for a collection. Only PMID 39576005 has Ch+/Ch-. */
export function catalogColumnsFor(pmid: string | null): (typeof catalogColumns)[number][] {
  return catalogColumns.filter(name => name !== CHOLINERGIC_COLUMN || hasCholinergicLabels(pmid));
}

/**
 * Free the browser's 3D drawing contexts held by a plot that is about to be discarded.
 * Browsers allow only a few at once. Plots left waiting for garbage collection would
 * otherwise make the browser take away the gallery's.
 */
function releaseContexts(container: HTMLElement): void {
  for (const canvas of container.querySelector("nice-pool")?.shadowRoot?.querySelectorAll<HTMLCanvasElement>("canvas.gl-canvas") ?? []) {
    canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** Filter a run opens with. Cohorts of PMID 39576005 open on Ch+, as in the paper. */
export function openingFilter(run: AnalysisRun): Record<string, string> {
  const opensOnChPlus = hasCholinergicLabels(run.pmid) && run.scope === "cohort"
    && run.cells.some(cell => cell.metadata[CHOLINERGIC_COLUMN] === "Ch+");
  return opensOnChPlus ? { [CHOLINERGIC_COLUMN]: "Ch+" } : {};
}

/** Links between plotted rows and the neuron selected on the page. */
type SelectionLink = {
  selectedNeuron: () => number | null;
  /** Called when every selected plot row belongs to one neuron. */
  onSelect: (neuronId: number) => void;
};

/**
 * Create a lazy plot presenter that discards views superseded during module loading.
 * `highlight` marks the page's selected neuron in the current plot.
 */
export function mountAnalysisResults(container: HTMLElement, link: SelectionLink): {
  show: (view: AnalysisView | null) => void;
  highlight: () => void;
} {
  let active: AnalysisView | null = null;
  let plotted: { plot: NicePoolElement; neuronByRow: Map<string, number> } | null = null;

  // Setting a selection emits no event, so this cannot loop back to the page.
  function highlight(): void {
    if (!plotted) return;
    const { plot, neuronByRow } = plotted;
    const neuronId = link.selectedNeuron();
    const selectedRowIds = [...neuronByRow].filter(([, id]) => id === neuronId).map(([rowId]) => rowId);
    // Keep the clicked tip, fork or radius as the primary row of its neuron.
    const { primaryRowId } = plot.getSelection();
    plot.setSelection({
      primaryRowId: primaryRowId !== null && selectedRowIds.includes(primaryRowId) ? primaryRowId : selectedRowIds[0] ?? null,
      selectedRowIds,
    });
  }

  function onPlotSelection(event: Event): void {
    if (!plotted || event.target !== plotted.plot) return;
    const { selectedRowIds } = (event as CustomEvent<NicePoolSelection>).detail;
    const neuronIds = new Set(selectedRowIds.map(rowId => plotted!.neuronByRow.get(rowId)));
    const [neuronId] = neuronIds;
    // Clearing the plot, a lasso over several neurons, and averaged points leave the page alone.
    if (neuronIds.size === 1 && neuronId !== undefined) link.onSelect(neuronId);
  }
  container.addEventListener("nicepool-selection-change", onPlotSelection);

  async function render(view: AnalysisView): Promise<void> {
    try {
      await import("virtual:nicepool-element");
      if (active !== view) return;
      const { run, tableId } = view;
      const table = run.cells[0].tables[tableId];
      const { presets, averageBy } = tablePlots[tableId];
      const pooled = averageBy !== undefined && run.scope === "cohort";
      const preFilters = openingFilter(run);
      const catalog = catalogColumnsFor(run.pmid);
      const groupBy = run.cells.some(cell => cell.metadata.species !== null) ? GROUP : "folder";
      const regroup = ({ groupColumn, colorColumn, ...settings }: PlotOverrides): PlotOverrides => ({
        ...settings, ...(groupColumn && { groupColumn: groupBy }), ...(colorColumn && { colorColumn: groupBy }),
      });
      const plot = document.createElement("nice-pool") as NicePoolElement;
      plot.setShowPresetEditing(false);
      plot.setControlsCollapsed(true);
      plot.setTablesCollapsed(true);
      plot.setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
      container.replaceChildren(plot);
      fitControlsToPane(plot);
      const schema = table.columns.map(
        ({ name, type, axis_label, category, categorical }) => ({ name, type, axis_label, category, categorical }),
      );
      for (const name of catalog) {
        schema.push({
          name, type: name === "neuron_id" ? "number" : "string", axis_label: name,
          category: "Catalog", categorical: true,
        });
      }
      plot.initializeData({
        rowIdColumn: table.row_id_column,
        schema,
        rows: run.cells.flatMap(cell => {
          const labels = Object.fromEntries(catalog.map(name => [name, cell.metadata[name] ?? null]));
          return cell.tables[tableId].rows.map(row => ({ ...row, ...labels }));
        }),
        // A column with no values offers nothing to filter.
        preFilterColumns: catalog.filter(name => filterColumns.includes(name) && run.cells.some(cell => cell.metadata[name] != null)),
        aggregation: pooled ? { groupByColumn: averageBy, preserveColumns: [] } : undefined,
      }, presets.map(({ name, layout, plots }) => ({
        name,
        state: {
          layout,
          activePlotIndex: 0,
          plots: plots.map(settings => ({ ...regroup(settings), preFilters, dataLevel: pooled ? "aggregate" : "source" })),
        },
      })), presets[0].name);
      plotted = { plot, neuronByRow: new Map(run.cells.flatMap(cell =>
        cell.tables[tableId].rows.map(row => [String(row.row_id), cell.metadata.neuron_id] as const))) };
      highlight();
    } catch (error) {
      if (active !== view) return;
      container.textContent = errorMessage(error);
    }
  }

  function show(view: AnalysisView | null): void {
    if (active?.run === view?.run && active?.tableId === view?.tableId) return;
    active = view;
    plotted = null;
    releaseContexts(container);
    container.hidden = !view;
    container.textContent = view ? "Loading NicePool…" : "";
    if (view) void render(view);
  }
  return { show, highlight };
}
