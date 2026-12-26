/** Present named analysis datasets in the optional NicePool Custom Element. */
import type { AnalysisTable, ColumnSchema } from "../../packages/morphology-analysis/src/index.ts";

/** Catalog fields supplied by the host and attached to each source row. */
export type AnalysisCellMetadata = {
  neuron_id: number;
  neuron_name: string;
  species: string | null;
  strain: string | null;
  "Ch+/Ch-": string | null;
};

type AnalysisResult = {
  label: string;
  cells: readonly { metadata: AnalysisCellMetadata; table: AnalysisTable }[];
  scope: "selected" | "cohort";
};

interface NicePoolElement extends HTMLElement {
  initializeData(
    dataset: {
      rows: AnalysisTable["rows"];
      rowIdColumn: string;
      schema: readonly Pick<ColumnSchema, "name" | "type" | "axis_label" | "category" | "categorical">[];
      preFilterColumns: readonly string[];
      aggregation?: { groupByColumn: string; preserveColumns: readonly string[] };
    },
    presets: readonly {
      name: string;
      state: { layout: "1x1"; activePlotIndex: number; plots?: readonly {
        plotType: "scatter"; xColumn: string; yColumn: string;
        dataLevel?: "source" | "aggregate"; aggregateStatistic?: "mean";
      }[] };
    }[],
    defaultPresetName: string,
  ): void;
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

/** Create a lazy plot presenter that discards results superseded during module loading. */
export function mountAnalysisResults(container: HTMLElement): (result: AnalysisResult | null) => void {
  let active: AnalysisResult | null = null;
  async function render(result: AnalysisResult): Promise<void> {
    try {
      await import("virtual:nicepool-element");
      if (active !== result) return;
      const { table } = result.cells[0];
      const isSholl = table.table_id === "sholl_crossings";
      const pooled = isSholl && result.scope === "cohort";
      const plot = document.createElement("nice-pool") as NicePoolElement;
      plot.setShowPresetEditing(false);
      plot.setControlsCollapsed(true);
      plot.setTablesCollapsed(isSholl);
      plot.setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
      container.replaceChildren(plot);
      fitControlsToPane(plot);
      const schema = table.columns.map(
        ({ name, type, axis_label, category, categorical }) => ({ name, type, axis_label, category, categorical }),
      );
      for (const name of ["neuron_id", "neuron_name", "species", "strain", "Ch+/Ch-"] as const) {
        schema.push({
          name, type: name === "neuron_id" ? "number" : "string", axis_label: name,
          category: "Catalog", categorical: true,
        });
      }
      plot.initializeData({
        rowIdColumn: table.row_id_column,
        schema,
        rows: result.cells.flatMap(cell => cell.table.rows.map(row => ({ ...row, ...cell.metadata }))),
        preFilterColumns: [],
        aggregation: pooled ? { groupByColumn: "radius_um", preserveColumns: [] } : undefined,
      }, [{
        name: result.label,
        state: {
          layout: "1x1",
          activePlotIndex: 0,
          plots: isSholl ? [{
            plotType: "scatter", xColumn: "radius_um", yColumn: "crossing_count",
            dataLevel: pooled ? "aggregate" : "source",
            aggregateStatistic: "mean",
          }] : undefined,
        },
      }], result.label);
    } catch (error) {
      if (active !== result) return;
      container.textContent = error instanceof Error ? error.message : String(error);
    }
  }
  return result => {
    if (active === result) return;
    active = result;
    container.hidden = !result;
    container.textContent = result ? "Loading NicePool…" : "";
    if (result) void render(result);
  };
}
