/** Analysis panel: check SWC files, run every analysis, and choose which run and table to plot. */
import { parameterSchemas, type SomaKind, type TableId } from "../../packages/morphology-analysis/src/index.ts";
import { mountAnalysisResults, openingFilter } from "./analysis-results.ts";
import {
  analyzeCells, checkCells, errorMessage,
  type AnalysisRun, type AnalysisSettings, type CellInput, type CheckResult, type Progress,
} from "./analysis-run.ts";
import { deleteSavedRun, listSavedRuns, loadSavedRun, saveRun } from "./saved-runs.ts";

type Scope = AnalysisRun["scope"];
/** One entry in the Run list. A saved run is read from the browser when first opened. */
type RunEntry = { label: string; created_at: string; savedId?: number; run?: AnalysisRun };
type Source = { pmid: string; cells: CellInput[] } | { reason: string };

/** What the panel needs from the page. */
type AnalysisHost = {
  sourceFor: (scope: Scope) => Source;
  currentPmid: () => string | null;
  revealResults: () => void;
  selectedNeuron: () => number | null;
  selectNeuron: (neuronId: number) => void;
};

const tableLabels: Record<TableId, string> = {
  cell_morphology: "Per cell",
  sholl_crossings: "Sholl",
  radial_cable_length: "Radial cable",
  terminal_path_lengths: "Tips",
  bifurcation_angles: "Angles",
};

const somaLabels: Record<SomaKind, string> = {
  none: "without soma points",
  one_point: "with a one-point soma",
  three_point: "with a three-point soma",
  multi_point: "with a multi-point soma",
};

/** Settings shown in the panel. The engine's other options stay at their defaults. */
const settingSchemas = {
  somaZoneUm: parameterSchemas.bifurcation_angles.find(schema => schema.key === "somaZoneUm")!,
  radialStepUm: parameterSchemas.sholl_crossings.find(schema => schema.key === "radialStepUm")!,
};

function settingInput(schema: (typeof settingSchemas)[keyof AnalysisSettings]): HTMLLabelElement {
  const label = document.createElement("label");
  const input = document.createElement("input");
  const hint = document.createElement("span");
  input.type = "number";
  input.name = schema.key;
  input.required = true;
  input.step = "any";
  input.min = "0";
  input.value = String(schema.default);
  hint.className = "hint";
  hint.textContent = schema.description;
  label.append(`${schema.label} (${schema.units})`, input, hint);
  return label;
}

function checkSummary({ cells, skipped }: CheckResult, somaZoneUm: number): string {
  const kinds = new Map<SomaKind, number>();
  let warnings = 0;
  for (const { check } of cells) {
    kinds.set(check.somaKind, (kinds.get(check.somaKind) ?? 0) + 1);
    warnings += check.warnings.length;
  }
  return [
    `${cells.length} SWC(s) read`,
    ...Array.from(kinds, ([kind, count]) =>
      `${count} ${somaLabels[kind]}${kind === "none" ? ` (${somaZoneUm} µm soma zone)` : ""}`),
    `${warnings} warning(s)`,
    ...(skipped.length ? [`${skipped.length} unreadable, skipped`] : []),
  ].join(" · ");
}

/** Mount the Analysis panel for the current PMID. `highlight` marks the selected neuron in the plot. */
export function mountAnalysis(host: AnalysisHost): { refresh: () => void; highlight: () => void } {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const scope = get<HTMLSelectElement>("analysis-source");
  const checkButton = get<HTMLButtonElement>("check-swcs");
  const runButton = get<HTMLButtonElement>("run-analyses");
  const form = get<HTMLFormElement>("analysis-settings");
  const status = get("analysis-status");
  const checkPanel = get("analysis-check");
  const checkSummaryEl = get("analysis-check-summary");
  const warningList = get("analysis-warnings");
  const empty = get("analysis-empty");
  const resultPanel = get("analysis-results");
  const runSelect = get<HTMLSelectElement>("analysis-run");
  const tableSelect = get<HTMLSelectElement>("analysis-table");
  const summary = get("analysis-result-summary");
  const saveButton = get<HTMLButtonElement>("save-run");
  const deleteButton = get<HTMLButtonElement>("delete-run");
  const savedStatus = get("saved-run-status");
  const results = mountAnalysisResults(get("nicepool-result"), {
    selectedNeuron: host.selectedNeuron, onSelect: host.selectNeuron,
  });
  /** Run list per PMID. Unsaved runs are keyed by source, so a new run replaces the last one. */
  const entriesByPmid = new Map<string, Map<string, RunEntry>>();
  /** Box plots need several cells, so a single cell opens on its Sholl profile. */
  const tableByScope: Record<Scope, TableId> = { selected: "sholl_crossings", cohort: "cell_morphology" };
  let busy = false;
  let previousPmid: string | null = null;
  let previousSource = "";

  form.append(...Object.values(settingSchemas).map(settingInput));
  form.addEventListener("submit", event => event.preventDefault());

  const entries = () => entriesByPmid.get(host.currentPmid() ?? "");
  const selectedEntry = () => entries()?.get(runSelect.value);
  const savedKey = (id: number) => `saved:${id}`;
  const currentScope = (): Scope => scope.value === "cohort" ? "cohort" : "selected";

  function readSettings(): AnalysisSettings {
    if (!form.reportValidity()) throw new Error("Correct the settings first.");
    const value = (key: keyof AnalysisSettings) => (form.elements.namedItem(key) as HTMLInputElement).valueAsNumber;
    return { somaZoneUm: value("somaZoneUm"), radialStepUm: value("radialStepUm") };
  }

  function showCheck(result: CheckResult | null, somaZoneUm = 0): void {
    checkPanel.hidden = !result;
    if (!result) return;
    checkSummaryEl.textContent = checkSummary(result, somaZoneUm);
    const issues = [
      ...result.skipped.map(({ metadata, reason }) => ({ metadata, message: `Unreadable: ${reason}` })),
      ...result.cells.flatMap(({ metadata, check }) => check.warnings.map(({ message }) => ({ metadata, message }))),
    ];
    warningList.hidden = !issues.length;
    warningList.replaceChildren(...issues.map(({ metadata, message }) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${metadata.neuron_name}: ${message}`;
      button.addEventListener("click", () => host.selectNeuron(metadata.neuron_id));
      item.append(button);
      return item;
    }));
  }

  async function renderRun(): Promise<void> {
    const entry = selectedEntry();
    saveButton.disabled = !entry || entry.savedId !== undefined;
    deleteButton.disabled = entry?.savedId === undefined;
    if (entry && !entry.run) {
      results.show(null);
      tableSelect.replaceChildren();
      summary.textContent = "Opening saved run…";
      try {
        entry.run = await loadSavedRun(entry.savedId!);
      } catch (error) {
        if (selectedEntry() === entry) summary.textContent = errorMessage(error);
        return;
      }
      if (selectedEntry() !== entry) return;
    }
    const run = entry?.run;
    if (!run) {
      results.show(null);
      return;
    }
    const tableId = tableByScope[run.scope];
    const tables = Object.keys(tableLabels) as TableId[];
    tableSelect.replaceChildren(...tables.map(id => new Option(tableLabels[id], id, false, id === tableId)));
    const rows = run.cells.reduce((total, cell) => total + cell.tables[tableId].rows.length, 0);
    summary.textContent = [
      `${run.cells.length} SWC(s)`, `${rows} rows`, run.cells[0].tables[tableId].row_grain,
      ...Object.values(openingFilter(run)).map(value => `opens on ${value} only`),
      ...(run.skipped.length ? [`${run.skipped.length} unreadable, skipped`] : []),
    ].join(" · ");
    results.show({ run, tableId });
  }

  function renderResults(activeKey = runSelect.value): void {
    const available = entries();
    empty.hidden = !!available?.size;
    resultPanel.hidden = !available?.size;
    const newestFirst = [...available ?? []].sort(([, a], [, b]) => b.created_at.localeCompare(a.created_at));
    runSelect.replaceChildren(...newestFirst.map(([key, { label, created_at, savedId }]) =>
      new Option(`${label} · ${new Date(created_at).toLocaleString()}${savedId === undefined ? "" : " · saved"}`, key)));
    if (available?.has(activeKey)) runSelect.value = activeKey;
    void renderRun();
  }

  /** Add the runs saved in this browser to a PMID's list the first time it is opened. */
  async function openPmid(pmid: string): Promise<void> {
    if (entriesByPmid.has(pmid)) return;
    const list = new Map<string, RunEntry>();
    entriesByPmid.set(pmid, list);
    try {
      for (const { id, ...saved } of await listSavedRuns(pmid)) list.set(savedKey(id), { ...saved, savedId: id });
      if (host.currentPmid() === pmid) renderResults();
    } catch (error) {
      savedStatus.textContent = `Saved runs are unavailable: ${errorMessage(error)}`;
    }
  }

  function refresh(): void {
    const pmid = host.currentPmid();
    if (pmid !== previousPmid) {
      previousPmid = pmid;
      savedStatus.textContent = "";
      renderResults();
      if (pmid) void openPmid(pmid);
    }
    // A check describes one source, so drop it when that source changes.
    const sourceKey = `${pmid}:${currentScope() === "cohort" ? "cohort" : host.selectedNeuron()}`;
    if (sourceKey !== previousSource) {
      previousSource = sourceKey;
      showCheck(null);
    }
    const source = host.sourceFor(currentScope());
    checkButton.disabled = runButton.disabled = busy || "reason" in source;
    if (!busy) status.textContent = "reason" in source ? source.reason : `Ready · ${source.cells.length} SWC(s)`;
  }

  /** Run one job at a time on the current source. The job stops if the PMID changes. */
  async function withSource(job: (
    source: Extract<Source, { pmid: string }>, scope: Scope, settings: AnalysisSettings, progress: Progress,
  ) => Promise<string | null>): Promise<void> {
    const selectedScope = currentScope();
    const source = host.sourceFor(selectedScope);
    if (busy || "reason" in source) return;
    busy = true;
    refresh();
    let outcome: string | null;
    try {
      outcome = await job(source, selectedScope, readSettings(), message => {
        if (host.currentPmid() !== source.pmid) return false;
        if (message) status.textContent = message;
        return true;
      });
    } catch (error) {
      outcome = errorMessage(error);
    }
    busy = false;
    refresh();
    if (outcome && host.currentPmid() === source.pmid) status.textContent = outcome;
  }

  checkButton.addEventListener("click", () => void withSource(async (source, _scope, settings, progress) => {
    const result = await checkCells(source.cells, progress);
    if (!result) return null;
    showCheck(result, settings.somaZoneUm);
    return `Checked ${source.cells.length} SWC(s).`;
  }));

  runButton.addEventListener("click", () => void withSource(async (source, selectedScope, settings, progress) => {
    const result = await analyzeCells(source.cells, settings, progress);
    if (!result) return null;
    showCheck(result, settings.somaZoneUm);
    const { neuron_id, neuron_name } = source.cells[0].metadata;
    const key = selectedScope === "cohort" ? "cohort" : String(neuron_id);
    const label = selectedScope === "cohort" ? "Full cohort" : neuron_name;
    const created_at = new Date().toISOString();
    entriesByPmid.get(source.pmid)!.set(key, { label, created_at, run: {
      pmid: source.pmid, scope: selectedScope, label, created_at, settings, ...result,
    } });
    savedStatus.textContent = "";
    renderResults(key);
    host.revealResults();
    return `Analyzed ${result.cells.length} SWC(s).`;
  }));

  saveButton.addEventListener("click", async () => {
    const list = entries();
    const key = runSelect.value;
    const entry = list?.get(key);
    if (!list || !entry?.run || entry.savedId !== undefined) return;
    saveButton.disabled = true;
    savedStatus.textContent = "Saving…";
    try {
      const id = await saveRun(entry.run);
      // A newer unsaved run may have taken this key while saving.
      if (list.get(key) === entry) list.delete(key);
      list.set(savedKey(id), { ...entry, savedId: id });
      savedStatus.textContent = "Saved in this browser.";
      if (entries() === list) renderResults(runSelect.value === key ? savedKey(id) : runSelect.value);
    } catch (error) {
      savedStatus.textContent = `Not saved: ${errorMessage(error)}`;
      if (selectedEntry() === entry) saveButton.disabled = false;
    }
  });

  deleteButton.addEventListener("click", async () => {
    const list = entries();
    const key = runSelect.value;
    const entry = list?.get(key);
    if (!list || entry?.savedId === undefined) return;
    if (!window.confirm(`Delete the saved run “${runSelect.selectedOptions[0].text}”? This cannot be undone.`)) return;
    try {
      await deleteSavedRun(entry.savedId);
      list.delete(key);
      savedStatus.textContent = "Deleted.";
      if (entries() === list) renderResults();
    } catch (error) {
      savedStatus.textContent = `Not deleted: ${errorMessage(error)}`;
    }
  });

  scope.addEventListener("change", refresh);
  runSelect.addEventListener("change", () => {
    savedStatus.textContent = "";
    void renderRun();
  });
  tableSelect.addEventListener("change", () => {
    const run = selectedEntry()?.run;
    if (!run) return;
    tableByScope[run.scope] = tableSelect.value as TableId;
    void renderRun();
  });
  return { refresh, highlight: results.highlight };
}
