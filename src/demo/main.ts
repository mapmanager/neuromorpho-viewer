import {
  fetchCngSwcText,
  fetchMorphometryById,
  fetchNeuronsByPmid,
  formatMorphometry,
  NEURON_TABLE_COLUMNS,
  neuronListLabel,
} from "../neuromorpho/api.ts";
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";
import { COMPARTMENT_LABELS, SwcViewer } from "../swc-viewer/index.ts";
import type { RenderMode, SwcQaReport } from "../swc-viewer/index.ts";

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Demo DOM node missing: ${selector}`);
  return el;
}

const viewerEl = requireEl<HTMLElement>("#viewer");
const fileInput = requireEl<HTMLInputElement>("#file");
const qaEl = requireEl<HTMLElement>("#qa");
const morphometryEl = requireEl<HTMLElement>("#morphometry");
const morphometryDetails = requireEl<HTMLDetailsElement>("#morphometry-details");
const localAnalysisDetails = requireEl<HTMLDetailsElement>("#local-analysis-details");
const metaRawEl = requireEl<HTMLElement>("#meta-raw");
const statusEl = requireEl<HTMLElement>("#status");
const catalogCountEl = requireEl<HTMLElement>("#catalog-count");
const pmidInput = requireEl<HTMLInputElement>("#pmid");
const fetchBtn = requireEl<HTMLButtonElement>("#fetch-pmid");
const tableHead = requireEl<HTMLTableSectionElement>("#neuron-table thead");
const tableBody = requireEl<HTMLTableSectionElement>("#neuron-table tbody");
const fitBtn = document.querySelector("#fit");
const frustaBtn = document.querySelector<HTMLButtonElement>("#mode-frusta");
const linesBtn = document.querySelector<HTMLButtonElement>("#mode-lines");

const viewer = new SwcViewer(viewerEl);
let loadedName = "";
let lastQa: SwcQaReport | null = null;
let renderMode: RenderMode = "frusta";
let neurons: NeuroMorphoNeuron[] = [];
let selectedId: number | null = null;
let selectAbort: AbortController | null = null;
let sortKey: string | null = null;
let sortDir: "asc" | "desc" = "asc";

function formatQa(qa: SwcQaReport, name: string, mode: RenderMode): string {
  const types = qa.typesPresent
    .map((type) => `${type}:${COMPARTMENT_LABELS[type] ?? `type ${type}`}`)
    .join(", ");
  return [
    `file: ${name}`,
    `renderMode: ${mode}`,
    `nodes: ${qa.nodeCount}`,
    `edges: ${qa.edgeCount}`,
    `roots: ${qa.rootCount}`,
    `somaProxy: ${qa.somaProxy} (spheres=${qa.somaNodeCount})`,
    `length_um: ${qa.totalLengthUm.toFixed(1)}`,
    `types: ${types || "(none)"}`,
    `missingParents: ${qa.missingParentCount}`,
    `selfParents: ${qa.selfParentCount}`,
    `clampedRadii: ${qa.clampedRadiusCount}`,
    `malformedLines: ${qa.malformedLineCount}`,
  ].join("\n");
}

function setStatus(message: string, isError = false): void {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function syncModeButtons(mode: RenderMode): void {
  frustaBtn?.classList.toggle("active", mode === "frusta");
  linesBtn?.classList.toggle("active", mode === "lines");
  if (lastQa && loadedName) {
    qaEl.textContent = formatQa(lastQa, loadedName, mode);
  }
}

function setMode(mode: RenderMode): void {
  if (!lastQa) {
    qaEl.textContent = "Load an SWC before switching render mode.";
    localAnalysisDetails.open = true;
    return;
  }
  viewer.setRenderMode(mode);
  renderMode = mode;
  syncModeButtons(mode);
}

function showNeuronRawJson(neuron: NeuroMorphoNeuron | null): void {
  metaRawEl.textContent = neuron ? JSON.stringify(neuron, null, 2) : "—";
}

function clearMorphometry(message: string): void {
  morphometryEl.textContent = message;
  morphometryDetails.open = false;
}

function applySwcText(text: string, name: string): void {
  lastQa = viewer.loadSwcText(text);
  loadedName = name;
  renderMode = "frusta";
  viewer.setRenderMode("frusta");
  syncModeButtons(renderMode);
  localAnalysisDetails.open = true;
}

function sortedNeurons(): NeuroMorphoNeuron[] {
  if (!sortKey) return neurons.slice();
  const column = NEURON_TABLE_COLUMNS.find((item) => item.key === sortKey);
  if (!column) return neurons.slice();
  const direction = sortDir === "asc" ? 1 : -1;
  return neurons.slice().sort((left, right) => {
    const a = column.value(left);
    const b = column.value(right);
    if (sortKey === "neuron_id") {
      return (Number(a) - Number(b)) * direction;
    }
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }) * direction;
  });
}

function renderTableHeader(): void {
  const row = document.createElement("tr");
  const indexTh = document.createElement("th");
  indexTh.textContent = "";
  indexTh.scope = "col";
  indexTh.className = "row-index";
  indexTh.title = "Clear sort (API order)";
  indexTh.classList.add("sortable");
  indexTh.addEventListener("click", () => {
    sortKey = null;
    sortDir = "asc";
    renderTableHeader();
    fillNeuronTable();
  });
  row.append(indexTh);
  for (const column of NEURON_TABLE_COLUMNS) {
    const th = document.createElement("th");
    th.textContent = column.label;
    th.scope = "col";
    th.dataset.sortKey = column.key;
    th.classList.add("sortable");
    if (sortKey === column.key) {
      th.classList.add(sortDir === "asc" ? "sorted-asc" : "sorted-desc");
    }
    th.title = `Sort by ${column.label}`;
    th.addEventListener("click", () => {
      if (sortKey === column.key) {
        sortDir = sortDir === "asc" ? "desc" : "asc";
      } else {
        sortKey = column.key;
        sortDir = "asc";
      }
      renderTableHeader();
      fillNeuronTable();
    });
    row.append(th);
  }
  tableHead.replaceChildren(row);
}

function fillNeuronTable(): void {
  const list = sortedNeurons();
  tableBody.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = NEURON_TABLE_COLUMNS.length + 1;
    cell.textContent = "No neurons loaded.";
    empty.append(cell);
    tableBody.append(empty);
    catalogCountEl.textContent = "Fetch a PMID to list SWCs";
    return;
  }

  catalogCountEl.textContent = `${list.length} SWCs`;
  const fragment = document.createDocumentFragment();
  list.forEach((neuron, index) => {
    const row = document.createElement("tr");
    row.dataset.neuronId = String(neuron.neuron_id);
    row.classList.toggle("selected", neuron.neuron_id === selectedId);
    row.title = neuronListLabel(neuron);

    const indexCell = document.createElement("td");
    indexCell.className = "row-index";
    indexCell.textContent = String(index + 1);
    row.append(indexCell);

    for (const column of NEURON_TABLE_COLUMNS) {
      const cell = document.createElement("td");
      const text = column.value(neuron);
      if (column.kind === "link") {
        const anchor = document.createElement("a");
        anchor.href = text;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.textContent = "open";
        anchor.title = text;
        anchor.addEventListener("click", (event) => event.stopPropagation());
        cell.append(anchor);
      } else {
        cell.textContent = text;
        cell.title = text;
        if (
          column.key === "brain_region" ||
          column.key === "cell_type" ||
          column.key === "neuron_name"
        ) {
          cell.classList.add("wrap");
        }
      }
      row.append(cell);
    }
    fragment.append(row);
  });
  tableBody.append(fragment);
}

function markSelectedRow(neuronId: number | null): void {
  selectedId = neuronId;
  for (const row of tableBody.querySelectorAll("tr[data-neuron-id]")) {
    if (!(row instanceof HTMLTableRowElement)) continue;
    row.classList.toggle("selected", Number(row.dataset.neuronId) === neuronId);
  }
}

async function onFetchPmid(): Promise<void> {
  const pmid = pmidInput.value.trim();
  fetchBtn.disabled = true;
  selectedId = null;
  sortKey = null;
  sortDir = "asc";
  setStatus(`Fetching reference_pmid:${pmid}…`);
  showNeuronRawJson(null);
  clearMorphometry("Select a catalog neuron to load NeuroMorpho Measurements.");
  try {
    const result = await fetchNeuronsByPmid(pmid);
    neurons = result.neurons;
    renderTableHeader();
    fillNeuronTable();
    const total = result.page?.totalElements ?? neurons.length;
    setStatus(`Loaded ${neurons.length} neurons (totalElements=${total}).`);
  } catch (error) {
    neurons = [];
    renderTableHeader();
    fillNeuronTable();
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    fetchBtn.disabled = false;
  }
}

async function onNeuronSelected(neuronId: number): Promise<void> {
  const neuron = neurons.find((item) => item.neuron_id === neuronId);
  if (!neuron) {
    setStatus(`Neuron id ${neuronId} not in current list.`, true);
    return;
  }

  markSelectedRow(neuronId);
  showNeuronRawJson(neuron);
  selectAbort?.abort();
  selectAbort = new AbortController();
  const { signal } = selectAbort;
  morphometryEl.textContent = "Loading Morphometry…";
  setStatus(`Downloading ${neuron.neuron_name}.CNG.swc + morphometry…`);
  const swcPromise = fetchCngSwcText(neuron, { signal });
  const morphPromise = fetchMorphometryById(neuron.neuron_id, { signal });
  try {
    const text = await swcPromise;
    if (signal.aborted) return;
    applySwcText(text, `${neuron.neuron_name}.CNG.swc`);
    setStatus(`Loaded ${neuron.neuron_name}.CNG.swc`);
  } catch (error) {
    if (signal.aborted) return;
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
  try {
    const morphometry = await morphPromise;
    if (signal.aborted) return;
    morphometryEl.textContent = formatMorphometry(morphometry);
    morphometryDetails.open = true;
  } catch {
    if (signal.aborted) return;
    clearMorphometry("Morphometry unavailable for this selection.");
  }
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  markSelectedRow(null);
  showNeuronRawJson(null);
  clearMorphometry("Select a catalog neuron to load NeuroMorpho Measurements.");
  const text = await file.text();
  applySwcText(text, file.name);
  setStatus(`Loaded local file ${file.name}`);
});

tableBody.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const row = target.closest("tr[data-neuron-id]");
  if (!(row instanceof HTMLTableRowElement)) return;
  const id = Number(row.dataset.neuronId);
  if (!Number.isFinite(id) || id <= 0) return;
  void onNeuronSelected(id);
});

fetchBtn.addEventListener("click", () => {
  void onFetchPmid();
});
pmidInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    void onFetchPmid();
  }
});

fitBtn?.addEventListener("click", () => viewer.fitCamera());
frustaBtn?.addEventListener("click", () => setMode("frusta"));
linesBtn?.addEventListener("click", () => setMode("lines"));
renderTableHeader();
fillNeuronTable();
syncModeButtons(renderMode);
