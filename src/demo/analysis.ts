/** Demo analysis forms and named NicePool results for the current PMID. */
import {
  bifurcationAngles, parameterSchemas, parseSwc, radialCableLength, resolveShollRadii,
  shollCrossings, terminalPathLengths,
  type AnalysisTable, type Morphology, type ParameterSchema, type Point, type ShollOptions, type TableId,
} from "../../packages/morphology-analysis/src/index.ts";
import { mountAnalysisResults, type AnalysisCellMetadata } from "./analysis-results.ts";

type Scope = "selected" | "cohort";
type CellInput = { metadata: AnalysisCellMetadata; text: string };
type Source = { pmid: string; cells: CellInput[] } | { reason: string };
type Run = { label: string; scope: Scope; cells: { metadata: AnalysisCellMetadata; table: AnalysisTable }[] };
type AnalysisPlan = {
  analyze: (morphology: Morphology, cellId: string) => AnalysisTable;
  prepareCohort?: (trees: readonly Morphology[]) => void;
};

const analysisLabels: Record<TableId, string> = {
  sholl_crossings: "Sholl crossings",
  radial_cable_length: "Radial cable length",
  terminal_path_lengths: "Terminal path lengths",
  bifurcation_angles: "Bifurcation angles",
};

function parameterInput(schema: ParameterSchema): HTMLLabelElement {
  const label = document.createElement("label");
  const input = document.createElement("input");
  const hint = document.createElement("span");
  label.append(schema.units ? `${schema.label} (${schema.units})` : schema.label);
  input.name = schema.key;
  input.required = schema.required;
  if (schema.type === "boolean") {
    input.type = "checkbox";
    input.checked = schema.default === true;
  } else if (schema.type === "integer") {
    input.type = "number";
    input.step = "1";
    if (schema.minimum !== undefined) input.min = String(schema.minimum);
  } else {
    input.type = "text";
    input.placeholder = schema.key === "centerUm" ? "x, y, z"
      : schema.key === "shellEdgesUm" ? "0, 10, 20, …" : "10, 20, 30, …";
  }
  hint.className = "hint";
  hint.textContent = schema.description;
  label.append(input, hint);
  return label;
}

function readAnalysis(id: TableId, form: HTMLFormElement): AnalysisPlan {
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const numbers = (name: string) => {
    const value = input(name).value.trim();
    return value ? value.split(/\s*,\s*|\s+/).map(token => token ? Number(token) : NaN) : [];
  };
  const code = () => input("compartmentCode").value === "" ? null : input("compartmentCode").valueAsNumber;
  const radial = () => {
    const center = numbers("centerUm");
    let centerUm: Point | null = null;
    if (center.length) {
      if (center.length !== 3) throw new Error("Center must contain three coordinates.");
      centerUm = [center[0], center[1], center[2]];
    }
    return { centerUm, compartmentCode: code() };
  };
  // Capture all parameter values before a batch starts.
  switch (id) {
    case "sholl_crossings": {
      const options: ShollOptions = { ...radial(), radiiUm: input("radiiUm").value.trim() ? numbers("radiiUm") : null };
      return {
        analyze: (tree, cellId) => shollCrossings(tree, cellId, options),
        prepareCohort: options.radiiUm === null
          ? trees => { options.radiiUm = resolveShollRadii(trees, options); }
          : undefined,
      };
    }
    case "radial_cable_length": {
      const options = { ...radial(), shellEdgesUm: input("shellEdgesUm").value.trim() ? numbers("shellEdgesUm") : null };
      return { analyze: (tree, cellId) => radialCableLength(tree, cellId, options) };
    }
    case "terminal_path_lengths": {
      const options = { compartmentCode: code() };
      return { analyze: (tree, cellId) => terminalPathLengths(tree, cellId, options) };
    }
    case "bifurcation_angles": {
      const options = { includeRootFork: input("includeRootFork").checked };
      return { analyze: (tree, cellId) => bifurcationAngles(tree, cellId, options) };
    }
  }
}

function option(value: string, label: string): HTMLOptionElement {
  return new Option(label, value);
}

/** Mount the Analysis forms and present completed runs for the current PMID. */
export function mountAnalysis(
  sourceFor: (scope: Scope) => Source,
  currentPmid: () => string | null,
  revealResults: () => void,
): { refresh: () => void } {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const forms = get("analysis-forms");
  const scope = get<HTMLSelectElement>("analysis-source");
  const status = get("analysis-status");
  const empty = get("analysis-empty");
  const resultPanel = get("analysis-results");
  const result = get<HTMLSelectElement>("analysis-result");
  const summary = get("analysis-result-summary");
  const showResult = mountAnalysisResults(get("nicepool-result"));
  const runsByPmid = new Map<string, Map<string, Run>>();
  const buttons: HTMLButtonElement[] = [];
  let running = false;

  const runs = () => runsByPmid.get(currentPmid() ?? "");
  const selectedRun = () => runs()?.get(result.value);
  const currentScope = () => scope.value === "cohort" ? "cohort" : "selected";

  function renderRun(): void {
    const run = selectedRun();
    if (!run) {
      showResult(null);
      return;
    }
    const { table } = run.cells[0];
    const isSholl = table.table_id === "sholl_crossings";
    const pooled = isSholl && run.scope === "cohort";
    const rows = run.cells.reduce((total, cell) => total + cell.table.rows.length, 0);
    summary.textContent = pooled
      ? `${run.cells.length} archived tracings per radius · ${table.rows.length} radii · ${rows} source rows`
      : `${run.cells.length} SWC(s) · ${rows} rows · ${table.row_grain}`;
    showResult(run);
  }

  function renderResults(activeKey = ""): void {
    const available = runs();
    const hasResults = !!available?.size;
    empty.hidden = hasResults;
    resultPanel.hidden = !hasResults;
    result.replaceChildren(...Array.from(available ?? [], ([id, run]) => option(id, run.label)));
    if (available?.has(activeKey)) result.value = activeKey;
    renderRun();
  }

  function refresh(): void {
    const source = sourceFor(currentScope());
    for (const button of buttons) button.disabled = running || "reason" in source;
    if (!running) status.textContent = "reason" in source ? source.reason
      : `Ready · ${source.cells.length} SWC(s)`;
  }

  async function runAnalysis(id: TableId, form: HTMLFormElement): Promise<void> {
    if (running) return;
    const selectedScope = currentScope();
    const source = sourceFor(selectedScope);
    if ("reason" in source) return;
    running = true;
    refresh();
    const cells: Run["cells"] = [];
    try {
      const plan = readAnalysis(id, form);
      let lastYield = performance.now();
      const pause = async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
        return currentPmid() === source.pmid;
      };
      const prepare = selectedScope === "cohort" ? plan.prepareCohort : undefined;
      const trees: Morphology[] = [];
      if (prepare) {
        for (const cell of source.cells) {
          status.textContent = `Reading SWC ${trees.length + 1} of ${source.cells.length} for the shared radius grid…`;
          try {
            trees.push(parseSwc(cell.text));
          } catch (error) {
            throw new Error(`${cell.metadata.neuron_name}: ${error instanceof Error ? error.message : String(error)}`);
          }
          if (performance.now() - lastYield >= 12 && !(await pause())) return;
        }
        prepare(trees);
      }
      for (const [index, cell] of source.cells.entries()) {
        status.textContent = `Analyzing ${cells.length + 1} of ${source.cells.length} SWCs…`;
        try {
          const { metadata } = cell;
          cells.push({
            metadata,
            table: plan.analyze(trees[index] ?? parseSwc(cell.text), String(metadata.neuron_id)),
          });
        } catch (error) {
          throw new Error(`${cell.metadata.neuron_name}: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (performance.now() - lastYield >= 12 && cells.length < source.cells.length && !(await pause())) return;
      }
      const available = runsByPmid.get(source.pmid) ?? new Map<string, Run>();
      const { neuron_id, neuron_name } = cells[0].metadata;
      const key = `${id}:${selectedScope === "cohort" ? "cohort" : neuron_id}`;
      const label = `${analysisLabels[id]} · ${selectedScope === "cohort" ? "Full cohort" : neuron_name}`;
      available.set(key, { cells, label, scope: selectedScope });
      runsByPmid.set(source.pmid, available);
      renderResults(key);
      revealResults();
      status.textContent = `Analyzed ${cells.length} SWC(s).`;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      const message = status.textContent;
      running = false;
      refresh();
      if (currentPmid() === source.pmid) status.textContent = message;
    }
  }

  for (const id of Object.keys(analysisLabels) as TableId[]) {
    const form = document.createElement("form");
    const group = document.createElement("fieldset");
    const title = document.createElement("legend");
    const button = document.createElement("button");
    title.textContent = analysisLabels[id];
    button.type = "submit";
    button.textContent = "Run analysis";
    group.append(title, ...parameterSchemas[id].map(parameterInput), button);
    form.append(group);
    form.addEventListener("submit", event => {
      event.preventDefault();
      void runAnalysis(id, form);
    });
    forms.append(form);
    buttons.push(button);
  }
  scope.addEventListener("change", refresh);
  result.addEventListener("change", renderRun);
  let previousPmid: string | null = null;
  return {
    refresh() {
      const pmid = currentPmid();
      if (pmid !== previousPmid) {
        previousPmid = pmid;
        renderResults();
      }
      refresh();
    },
  };
}
