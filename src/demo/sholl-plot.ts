/** Present one Sholl result in the optional NicePool Custom Element. */
import type { AnalysisTable, ColumnSchema } from "../../packages/morphology-analysis/src/index.ts";

interface NicePoolElement extends HTMLElement {
  initializeData(
    dataset: {
      rows: AnalysisTable["rows"];
      rowIdColumn: string;
      schema: readonly Pick<ColumnSchema, "name" | "type" | "axis_label" | "category" | "categorical">[];
      preFilterColumns: readonly string[];
    },
    presets: readonly {
      name: string;
      state: { layout: "1x1"; activePlotIndex: number; plots: readonly {
        plotType: "scatter"; xColumn: string; yColumn: string;
      }[] };
    }[],
    defaultPresetName: string,
  ): void;
  setControlsCollapsed(collapsed: boolean): void;
  setShowPresetEditing(visible: boolean): void;
  setTheme(theme: "dark" | "light"): void;
}

/** Create a lazy plot presenter that discards results superseded during module loading. */
export function mountShollPlot(container: HTMLElement): (table: AnalysisTable | null) => void {
  let active: AnalysisTable | null = null;
  let plot: NicePoolElement | undefined;
  async function render(table: AnalysisTable): Promise<void> {
    try {
      await import("virtual:nicepool-element");
      if (active !== table) return;
      if (!plot) {
        plot = document.createElement("nice-pool") as NicePoolElement;
        plot.setShowPresetEditing(false);
        plot.setControlsCollapsed(true);
        container.replaceChildren(plot);
      }
      plot.setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
      const keys = [table.row_id_column, "radius_um", "crossing_count"];
      const schema = table.columns
        .filter(column => keys.includes(column.name))
        .map(({ name, type, axis_label, category, categorical }) => ({ name, type, axis_label, category, categorical }));
      plot.initializeData({
        rowIdColumn: table.row_id_column,
        schema,
        rows: table.rows.map(row => Object.fromEntries(keys.map(key => [key, row[key]]))),
        preFilterColumns: [],
      }, [{
        name: "Sholl crossings",
        state: { layout: "1x1", activePlotIndex: 0, plots: [{
          plotType: "scatter", xColumn: "radius_um", yColumn: "crossing_count",
        }] },
      }], "Sholl crossings");
    } catch (error) {
      if (active !== table) return;
      plot = undefined;
      container.textContent = error instanceof Error ? error.message : String(error);
    }
  }
  return table => {
    if (active === table) return;
    active = table;
    container.hidden = !table;
    if (table) {
      if (!plot) container.textContent = "Loading NicePool…";
      void render(table);
    }
  };
}
