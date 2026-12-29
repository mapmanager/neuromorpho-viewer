/** Present named analysis datasets in the optional NicePool Custom Element. */
import {
  DENDRITE_CODES, compartmentName, type ColumnSchema, type TableId, type TableValue,
} from "../../packages/morphology-analysis/src/index.ts";
import { CHOLINERGIC_COLUMN, hasCholinergicLabels } from "../neuromorpho/cholinergic.ts";
import { catalogColumnsFor, catalogSchema, type CatalogColumn } from "../neuromorpho/columns.ts";
import { errorMessage, type AnalysisRun } from "./analysis-run.ts";

/** One table of one run. `compartment` is a choice from {@link compartmentChoices}, or null without any. */
type AnalysisView = { run: AnalysisRun; tableId: TableId; compartment: string | null };

/** Subset of NicePool plot settings used by the starting plots. */
type PlotOverrides = {
  plotType: "scatter" | "box" | "histogram" | "line";
  xColumn?: string;
  yColumn?: string;
  groupColumn?: string;
  colorColumn?: string;
  swarmGroupOffset?: number;
  pointSize?: number;
  showLegend?: boolean;
  showErrorBars?: boolean;
  preFilters?: Record<string, string>;
};

/** Named set of starting plots. */
type Preset = { name: string; layout: "1x1" | "2x2"; plots: PlotOverrides[] };

/** Catalog columns offered as one-value filters above the plots. */
const filterColumns: readonly string[] = ["species", CHOLINERGIC_COLUMN, "folder"];
/** Group column in the plots below, unless they show each compartment. Local files have no species, so they are grouped by folder. */
const GROUP = "species";

const boxBySpecies = (yColumn: string): PlotOverrides =>
  ({ plotType: "box", yColumn, groupColumn: GROUP, colorColumn: GROUP, swarmGroupOffset: 0 });
const scatterBySpecies = (xColumn: string, yColumn: string): PlotOverrides =>
  ({ plotType: "scatter", xColumn, yColumn, colorColumn: GROUP });

/** Mean across cells at each distance, with its standard error. One line per compartment or group. */
const meanProfile = (xColumn: string, yColumn: string): PlotOverrides =>
  ({ plotType: "line", xColumn, yColumn, colorColumn: GROUP, pointSize: 4, showLegend: true, showErrorBars: true });

/** Presets offered for each table. The first one opens. */
export const tablePresets: Record<TableId, Preset[]> = {
  cell_morphology: [
    { name: "Branching", layout: "2x2", plots: [
      "branch_point_count", "second_order_process_count", "branch_points_per_primary", "projected_area_um2",
    ].map(boxBySpecies) },
    { name: "Branch shape", layout: "2x2", plots: [
      "mean_branch_length_um", "mean_tortuosity", "partition_asymmetry", "max_branch_order",
    ].map(boxBySpecies) },
    { name: "Direction and area", layout: "2x2", plots: [
      "mean_root_angle_rad", "centripetal_bias", "process_area_um2", "cable_length_per_primary_um",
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
  ],
  sholl_crossings: [{ name: "Sholl", layout: "1x1", plots: [meanProfile("radius_um", "crossing_count")] }],
  radial_cable_length: [{ name: "Radial cable", layout: "1x1", plots: [meanProfile("outer_radius_um", "cable_length_um")] }],
  terminal_path_lengths: [{ name: "Tips", layout: "1x1", plots: [boxBySpecies("path_length_um")] }],
  bifurcation_angles: [{ name: "Angles", layout: "1x1", plots: [boxBySpecies("local_angle_rad")] }],
};
/** Tables with several distances per cell, drawn as lines. */
const profileTables: readonly TableId[] = ["sholl_crossings", "radial_cable_length"];

/** Choice that plots every compartment side by side. */
export const EACH_COMPARTMENT = "Each compartment";
const ALL = compartmentName(null);
const DENDRITES = compartmentName(DENDRITE_CODES);
/** Groups that repeat cable found in other compartments. */
const combined: readonly string[] = [DENDRITES, ALL];

/**
 * Compartments that one table can be plotted for, and the one it opens on.
 * Empty when a run was only measured whole.
 */
export function compartmentChoices(run: AnalysisRun, tableId: TableId): { choices: string[]; opening: string | null } {
  const found = new Set(run.cells.flatMap(cell => cell.tables[tableId].rows.map(row => String(row.compartment ?? ALL))));
  const separate = [...found].filter(name => !combined.includes(name));
  if (!separate.length) return { choices: [], opening: null };
  return { choices: [EACH_COMPARTMENT, ...separate, ...combined.filter(name => found.has(name))], opening: EACH_COMPARTMENT };
}

/** Whether a row belongs to the chosen compartment. Lines also show the whole cell beside its parts. */
function inCompartment(row: Readonly<Record<string, TableValue>>, compartment: string | null, tableId: TableId): boolean {
  if (compartment === null) return true;
  const name = String(row.compartment);
  if (compartment !== EACH_COMPARTMENT) return name === compartment;
  return !combined.includes(name) || (name === ALL && profileTables.includes(tableId));
}

type NicePoolSelection = { primaryRowId: string | null; selectedRowIds: readonly string[] };

/** Column description sent to NicePool. */
type PlotColumn = Pick<ColumnSchema, "name" | "type" | "axis_label" | "category" | "categorical" | "units" | "description">;

interface NicePoolElement extends HTMLElement {
  initializeData(
    dataset: {
      rows: readonly Readonly<Record<string, TableValue>>[];
      rowIdColumn: string;
      schema: readonly PlotColumn[];
      preFilterColumns: readonly string[];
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
// Its minimum height of 480px would not fit the pane in a short window.
function fitToPane(plot: NicePoolElement): void {
  const style = document.createElement("style");
  style.textContent = `
    .nicepool-shell { min-height: 0; }
    .nicepool-summary-panel { max-height: calc(100% - 10rem); } /* Leaves room for the preset list and plots. */
    @container (max-width: 700px) {
      .nicepool-shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: fit-content(min(10rem, 25%)) minmax(0, 1fr) auto; }
      .nicepool-controls { grid-row: 1; height: auto; max-height: none; }
      .nicepool-controls-collapsed, .nicepool-splitter-vertical { display: none; }
      .nicepool-plot-region { grid-row: 2; }
      .nicepool-footer { grid-row: 3; }
    }
  `;
  plot.shadowRoot?.append(style);
}

/** Filter a run opens with. Cohorts of PMID 39576005 open on Ch+, as in the paper. */
export function openingFilter(run: AnalysisRun): Record<string, string> {
  const opensOnChPlus = hasCholinergicLabels(run.pmid) && run.scope === "cohort"
    && run.cells.some(cell => cell.metadata[CHOLINERGIC_COLUMN] === "Ch+");
  return opensOnChPlus ? { [CHOLINERGIC_COLUMN]: "Ch+" } : {};
}

/**
 * Settings for all four plots NicePool holds. Those a preset leaves out repeat its first plot,
 * so a larger layout keeps the same filter and grouping.
 */
export function fourPlots(plots: readonly PlotOverrides[]): PlotOverrides[] {
  return Array.from({ length: 4 }, (_, index) => plots[index] ?? plots[0]);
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
  /** Give the plots the page's light or dark theme. */
  syncTheme: () => void;
} {
  let active: AnalysisView | null = null;
  let plotted: { plot: NicePoolElement; neuronByRow: Map<string, number> } | null = null;
  // One element shows every table, so its open panels and tab survive a change of table.
  let element: NicePoolElement | null = null;

  function syncTheme(): void {
    element?.setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }

  function nicePool(): NicePoolElement {
    if (!element) {
      element = document.createElement("nice-pool") as NicePoolElement;
      element.setShowPresetEditing(false);
      element.setControlsCollapsed(true);
      element.setTablesCollapsed(true);
      container.replaceChildren(element);
      fitToPane(element);
    }
    syncTheme();
    return element;
  }

  // Setting a selection emits no event, so this cannot loop back to the page.
  function highlight(): void {
    if (!plotted) return;
    const { plot, neuronByRow } = plotted;
    // With one neuron, every point would be marked and hide the compartment colors.
    if (new Set(neuronByRow.values()).size < 2) return;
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
      const { run, tableId, compartment } = view;
      const table = run.cells[0].tables[tableId];
      const presets = tablePresets[tableId];
      const each = compartment === EACH_COMPARTMENT;
      const preFilters = openingFilter(run);
      const catalog = catalogColumnsFor(run.pmid);
      const groupBy = each ? "compartment" : run.pmid !== null ? GROUP : "folder";
      // Coloring drops rows without a value, so a line needs at least one cell that has it.
      const canColor = each || run.cells.some(cell => cell.metadata[groupBy as CatalogColumn] != null);
      const regroup = ({ groupColumn, colorColumn, ...settings }: PlotOverrides): PlotOverrides => ({
        ...settings, ...(groupColumn && { groupColumn: groupBy }),
        ...((colorColumn || each) && (canColor || settings.plotType !== "line") && { colorColumn: groupBy }),
      });
      const plot = nicePool();
      // NicePool lists these in its Columns tab. It plots without units and description.
      const schema: PlotColumn[] = table.columns.map(
        ({ name, type, axis_label, category, categorical, units, description }) =>
          ({ name, type, axis_label, category, categorical, units, description }),
      );
      const rowId = schema.splice(schema.findIndex(({ name }) => name === table.row_id_column), 1);
      for (const name of catalog) {
        const { label, description } = catalogSchema[name];
        schema.push({
          name, type: name === "neuron_id" ? "number" : "string", axis_label: label,
          category: "Catalog", categorical: true, units: null, description,
        });
      }
      schema.push(...rowId); // Long and rarely read, so shown last.
      const rows = run.cells.flatMap(cell => {
        const labels = Object.fromEntries(catalog.map(name => [name, cell.metadata[name] ?? null]));
        return cell.tables[tableId].rows.filter(row => inCompartment(row, compartment, tableId)).map(row => ({ ...row, ...labels }));
      });
      plot.initializeData({
        rowIdColumn: table.row_id_column,
        schema,
        rows,
        // A column with no values offers nothing to filter.
        preFilterColumns: catalog.filter(name => filterColumns.includes(name) && run.cells.some(cell => cell.metadata[name] != null)),
      }, presets.map(({ name, layout, plots }) => ({
        name,
        state: {
          layout,
          activePlotIndex: 0,
          plots: fourPlots(plots).map(settings => ({ ...regroup(settings), preFilters })),
        },
      })), presets[0].name);
      plotted = { plot, neuronByRow: new Map(rows.map(row => [String(row.row_id), Number(row.neuron_id)])) };
      highlight();
    } catch (error) {
      if (active !== view) return;
      element = null;
      container.textContent = errorMessage(error);
    }
  }

  function show(view: AnalysisView | null): void {
    if (active?.run === view?.run && active?.tableId === view?.tableId && active?.compartment === view?.compartment) return;
    active = view;
    plotted = null;
    container.hidden = !view;
    if (view && !element) container.textContent = "Loading NicePool…";
    if (view) void render(view);
  }
  return { show, highlight, syncTheme };
}
