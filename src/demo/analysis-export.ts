/** Results block of the Analysis panel: download or copy the tables of the run being shown. */
import {
  cohortFiles, cohortTable, toDelimitedText, type CellLabels, type TableId,
} from "../../packages/morphology-analysis/src/index.ts";
import { catalogColumnsFor } from "../neuromorpho/columns.ts";
import { errorMessage, type AnalysisCellMetadata, type AnalysisRun } from "./analysis-run.ts";

/** Cell identity plus the neuron table's columns, as in the plots. */
const labelsFor = (run: AnalysisRun) => {
  const columns = catalogColumnsFor(run.pmid);
  return (metadata: AnalysisCellMetadata): CellLabels => ({
    ...Object.fromEntries(columns.map(name => [name, metadata[name] ?? null])), cell_id: String(metadata.neuron_id),
  });
};

/** Start of a file name, such as `pmid-32463356_full-cohort`. */
export function exportName({ pmid, label }: Pick<AnalysisRun, "pmid" | "label">): string {
  const safe = label.trim().toLowerCase().replace(/(\.cng)?\.swc$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-");
  return `${pmid === null ? "local-files" : `pmid-${pmid}`}_${safe}`;
}

/** One table of a run as text. */
export function exportTable(run: AnalysisRun, id: TableId, delimiter: "," | "\t"): string {
  return toDelimitedText(cohortTable(run.cells, id, labelsFor(run)), delimiter);
}

/** Every result file of a run in one zip, inside a folder of the same name. */
export async function exportZip(run: AnalysisRun): Promise<Uint8Array<ArrayBuffer>> {
  const { zipSync, strToU8 } = await import("three/examples/jsm/libs/fflate.module.js");
  const folder = exportName(run);
  return zipSync(Object.fromEntries(cohortFiles(run, run.settings, labelsFor(run))
    .map(({ name, text }) => [`${folder}/${name}`, strToU8(text)])));
}

function download(name: string, content: BlobPart, type: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000); // Some browsers read it after the click.
}

/** Mount the Results block. `show` takes the run in view, or null to hide the block. */
export function mountAnalysisExport(tableLabels: Record<TableId, string>): { show: (run: AnalysisRun | null) => void } {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const section = get("analysis-export");
  const title = get("export-run");
  const allButton = get<HTMLButtonElement>("export-all");
  const table = get<HTMLTableElement>("export-tables");
  const status = get("export-status");
  let current: AnalysisRun | null = null;

  async function attempt(work: (run: AnalysisRun) => Promise<string> | string): Promise<void> {
    if (!current) return;
    try {
      status.textContent = await work(current);
    } catch (error) {
      status.textContent = `Not done: ${errorMessage(error)}`;
    }
  }

  function button(text: string, label: string, work: (run: AnalysisRun) => Promise<string> | string): HTMLButtonElement {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = text;
    element.title = label;
    element.setAttribute("aria-label", label);
    element.addEventListener("click", () => void attempt(work));
    return element;
  }

  const rowCounts = new Map<TableId, HTMLTableCellElement>();
  for (const [id, label] of Object.entries(tableLabels) as [TableId, string][]) {
    const row = table.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = label;
    row.append(name);
    rowCounts.set(id, row.insertCell());
    row.insertCell().append(button("Copy", `Copy the ${label} table for a spreadsheet`, async run => {
      await navigator.clipboard.writeText(exportTable(run, id, "\t"));
      return `Copied ${label}. Paste it into a spreadsheet.`;
    }));
    row.insertCell().append(button("CSV", `Download the ${label} table as CSV`, run => {
      download(`${exportName(run)}_${id}.csv`, exportTable(run, id, ","), "text/csv");
      return `Downloaded ${label}.`;
    }));
  }
  allButton.addEventListener("click", () => void attempt(async run => {
    download(`${exportName(run)}.zip`, await exportZip(run), "application/zip");
    return "Downloaded all five tables.";
  }));

  function show(run: AnalysisRun | null): void {
    if (run === current) return;
    current = run;
    status.textContent = "";
    section.hidden = !run;
    if (!run) return;
    title.textContent = `${run.label} · ${run.cells.length} cell${run.cells.length === 1 ? "" : "s"} · ${new Date(run.created_at).toLocaleString()}`;
    for (const [id, cell] of rowCounts) {
      const count = run.cells.reduce((sum, { tables }) => sum + tables[id].rows.length, 0);
      cell.textContent = `${count.toLocaleString()} rows`;
    }
  }
  return { show };
}
