/**
 * Demo shell: PMID catalog → row select → SWC + morphometry → {@link SwcViewer}.
 * Not part of the reusable library API. Display controls live in viewer chrome.
 */

import {
  fetchCngSwcText,
  fetchMorphometryById,
  fetchNeuronsByPmid,
  formatMorphometry,
  NEURON_TABLE_COLUMNS,
  neuronListLabel,
} from "../neuromorpho/api.ts";
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";
import { COMPARTMENT_LABELS, SwcGrid, SwcViewer } from "../swc-viewer/index.ts";
import type { SwcQaReport } from "../swc-viewer/index.ts";

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Demo DOM node missing: ${selector}`);
  return el;
}

const viewerEl = requireEl<HTMLElement>("#viewer");
const appBody = requireEl<HTMLElement>("#app-body");
const sidebar = requireEl<HTMLElement>("#sidebar");
const sidebarDivider = requireEl<HTMLElement>("#sidebar-divider");

function resizeSidebar(width: number): void {
  const clampedWidth = Math.max(0, Math.min(width, appBody.clientWidth * 0.75));
  appBody.style.setProperty("--sidebar-width", `${clampedWidth}px`);
  sidebar.hidden = clampedWidth === 0;
}

let dividerGrabOffset = 0;
sidebarDivider.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  dividerGrabOffset = event.clientX - sidebarDivider.getBoundingClientRect().left;
  sidebarDivider.setPointerCapture(event.pointerId);
});
sidebarDivider.addEventListener("pointermove", event => {
  if (!sidebarDivider.hasPointerCapture(event.pointerId)) return;
  resizeSidebar(event.clientX - appBody.getBoundingClientRect().left - dividerGrabOffset);
});
sidebarDivider.addEventListener("keydown", event => {
  const width = sidebar.getBoundingClientRect().width;
  switch (event.key) {
    case "ArrowLeft": resizeSidebar(width - 24); break;
    case "ArrowRight": resizeSidebar(width + 24); break;
    case "Home": resizeSidebar(0); break;
    case "End": resizeSidebar(appBody.clientWidth); break;
    default: return;
  }
  event.preventDefault();
});
const sidebarSizeObserver = new ResizeObserver(() => {
  const percent = appBody.clientWidth ? sidebar.getBoundingClientRect().width / appBody.clientWidth * 100 : 0;
  sidebarDivider.setAttribute("aria-valuenow", String(Math.round(percent)));
});
sidebarSizeObserver.observe(appBody);
sidebarSizeObserver.observe(sidebar);
// Local Open SWC file input — restore with #file in index.html when re-enabled.
// const fileInput = requireEl<HTMLInputElement>("#file");
const qaEl = requireEl<HTMLElement>("#qa");
const morphometryEl = requireEl<HTMLElement>("#morphometry");
const morphometryDetails = requireEl<HTMLDetailsElement>("#morphometry-details");
const localAnalysisDetails = requireEl<HTMLDetailsElement>("#local-analysis-details");
const swcTextEl = requireEl<HTMLElement>("#swc-text");
const metaRawEl = requireEl<HTMLElement>("#meta-raw");
const statusEl = requireEl<HTMLElement>("#status");
const selectedNeuronEl = requireEl<HTMLElement>("#selected-neuron");
const pubmedLink = requireEl<HTMLAnchorElement>("#pubmed-link");
const pmidInput = requireEl<HTMLInputElement>("#pmid");
const fetchBtn = requireEl<HTMLButtonElement>("#fetch-pmid");
const tableHead = requireEl<HTMLTableSectionElement>("#neuron-table thead");
const tableBody = requireEl<HTMLTableSectionElement>("#neuron-table tbody");

const themeToggle = requireEl<HTMLInputElement>("#theme-toggle");
const VIEWER_BG_DARK = 0x0f172a;
const VIEWER_BG_LIGHT = 0xf1f5f9;

const viewer = new SwcViewer(viewerEl);
let loadedName = "";
let lastQa: SwcQaReport | null = null;
let neurons: NeuroMorphoNeuron[] = [];
let selectedId: number | null = null;
let selectAbort: AbortController | null = null;
let sortKey: string | null = null;
let sortDir: "asc" | "desc" = "asc";
let viewerStatus = "";
let viewerStatusError = false;
let galleryStatus = "";
let galleryPaused = false;
let gallery: SwcGrid | undefined;

/** Apply demo + viewer background for dark (default) or light theme. */
function applyTheme(dark: boolean): void {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeToggle.checked = dark;
  themeToggle.setAttribute("aria-checked", dark ? "true" : "false");
  const background = dark ? VIEWER_BG_DARK : VIEWER_BG_LIGHT;
  viewer.setBackground(background);
  gallery?.setBackground(background);
}

applyTheme(true);

function formatQa(qa: SwcQaReport, name: string): string {
  const types = qa.typesPresent
    .map((type) => `${type}:${COMPARTMENT_LABELS[type] ?? `type ${type}`}`)
    .join(", ");
  return [
    `file: ${name}`,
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
  viewerStatus = message;
  viewerStatusError = isError;
  renderStatus();
}

function renderStatus(): void {
  const inGallery = !galleryScroll.hidden;
  const progress = inGallery || galleryRun || galleryPaused ? galleryStatus : "";
  const isError = !inGallery && viewerStatusError;
  const message = isError && progress ? `${viewerStatus} · ${progress}` : progress || viewerStatus;
  statusEl.classList.toggle("error", isError);
  if (statusEl.textContent === message) return;
  statusEl.textContent = message;
  statusEl.title = message;
}

/** Show or hide a PubMed deep link for the fetched PMID. */
function setPubmedLink(pmid: string | null): void {
  if (!pmid) {
    pubmedLink.hidden = true;
    pubmedLink.removeAttribute("href");
    pubmedLink.textContent = "";
    return;
  }
  pubmedLink.href = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
  pubmedLink.textContent = `PubMed ${pmid}`;
  pubmedLink.hidden = false;
}

function showNeuronRawJson(neuron: NeuroMorphoNeuron | null): void {
  metaRawEl.textContent = neuron ? JSON.stringify(neuron, null, 2) : "—";
}

function clearMorphometry(message: string): void {
  morphometryEl.textContent = message;
  morphometryDetails.open = false;
}

function clearSwcText(message = "No morphology loaded."): void {
  swcTextEl.textContent = message;
}

function applySwcText(text: string, name: string): void {
  // Preserve viewer display state (tubes/lines, line width, scale bar, chrome).
  // loadSwcText rebuilds geometry and fits the camera to the new structure.
  lastQa = viewer.loadSwcText(text);
  loadedName = name;
  writeSingleMetadata(qaEl, formatQa(lastQa, loadedName));
  writeSingleMetadata(swcTextEl, text);
  if (galleryScroll.hidden) localAnalysisDetails.open = true;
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
    return;
  }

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

function markSelectedRow(neuronId: number | null, reveal = false): void {
  selectedId = neuronId;
  const name = neurons.find(neuron => neuron.neuron_id === neuronId)?.neuron_name ?? "";
  selectedNeuronEl.textContent = name;
  selectedNeuronEl.title = name;
  for (const row of tableBody.querySelectorAll("tr[data-neuron-id]")) {
    if (!(row instanceof HTMLTableRowElement)) continue;
    const selected = Number(row.dataset.neuronId) === neuronId;
    row.classList.toggle("selected", selected);
    if (selected && reveal) row.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

async function onFetchPmid(): Promise<void> {
  const pmid = pmidInput.value.trim();
  clearGallery();
  selectAbort?.abort();
  loadGallery.disabled = true;
  fetchBtn.disabled = true;
  markSelectedRow(null);
  sortKey = null;
  sortDir = "asc";
  setStatus(`Fetching PMID ${pmid}…`);
  setPubmedLink(null);
  showNeuronRawJson(null);
  clearMorphometry("Select a catalog neuron to load NeuroMorpho Measurements.");
  clearSwcText();
  qaEl.textContent = "No morphology loaded.";
  try {
    const result = await fetchNeuronsByPmid(pmid);
    neurons = result.neurons;
    loadGallery.disabled = neurons.length === 0;
    renderTableHeader();
    fillNeuronTable();
    const total = result.page?.totalElements ?? neurons.length;
    setStatus(total === neurons.length
      ? `${total} neurons found`
      : `${neurons.length} of ${total} neurons listed`);
    setPubmedLink(pmid);
  } catch (error) {
    neurons = [];
    renderTableHeader();
    fillNeuronTable();
    setStatus(error instanceof Error ? error.message : String(error), true);
    setPubmedLink(null);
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
  if (!galleryScroll.hidden && gallery) {
    gallery.select(String(neuronId), true);
    selectGalleryNeuron(neuronId);
    return;
  }
  showNeuronRawJson(neuron);
  selectAbort?.abort();
  selectAbort = new AbortController();
  const { signal } = selectAbort;
  morphometryEl.textContent = "Loading Morphometry…";
  setStatus("Loading SWC…");
  const swcPromise = fetchCngSwcText(neuron, { signal });
  const morphPromise = fetchMorphometryById(neuron.neuron_id, { signal });
  try {
    const text = await swcPromise;
    if (signal.aborted) return;
    applySwcText(text, `${neuron.neuron_name}.CNG.swc`);
    setStatus("SWC loaded");
  } catch (error) {
    if (signal.aborted) return;
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
  try {
    const morphometry = await morphPromise;
    if (signal.aborted) return;
    writeSingleMetadata(morphometryEl, formatMorphometry(morphometry));
    if (galleryScroll.hidden) morphometryDetails.open = true;
  } catch {
    if (signal.aborted) return;
    writeSingleMetadata(morphometryEl, "Morphometry unavailable for this selection.");
    if (galleryScroll.hidden) morphometryDetails.open = false;
  }
}

/*
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  markSelectedRow(null);
  showNeuronRawJson(null);
  clearMorphometry("Select a catalog neuron to load NeuroMorpho Measurements.");
  clearSwcText("Loading local SWC…");
  const text = await file.text();
  applySwcText(text, file.name);
  setStatus(`Loaded local file ${file.name}`);
});
*/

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
themeToggle.addEventListener("change", () => {
  applyTheme(themeToggle.checked);
});

renderTableHeader();
fillNeuronTable();

const loadGallery = requireEl<HTMLButtonElement>("#load-gallery");
const stopGallery = requireEl<HTMLButtonElement>("#stop-gallery");
const retryGallery = requireEl<HTMLButtonElement>("#retry-gallery");
const toggleGallery = requireEl<HTMLButtonElement>("#toggle-gallery");
const resetGalleryView = requireEl<HTMLButtonElement>("#reset-gallery-view");
const galleryWidthControl = requireEl<HTMLLabelElement>("#gallery-width-control");
const galleryLineWidth = requireEl<HTMLInputElement>("#gallery-line-width");
const galleryScroll = requireEl<HTMLElement>("#gallery-scroll");
const galleryHost = requireEl<HTMLDivElement>("#swc-gallery");
type GalleryState = "queued" | "loading" | "loaded" | "failed";
let galleryLineWidthPx = galleryLineWidth.valueAsNumber;
let gallerySelectedId: number | null = null;
let galleryRun: AbortController | undefined;
const galleryStates = new Map<number, GalleryState>();
const gallerySwcs = new Map<number, { text: string; analysis: string }>();
let galleryMetadataAbort: AbortController | undefined;
const metadataFields = [metaRawEl, morphometryEl, swcTextEl, qaEl];
const singleMetadata = new Map<HTMLElement, string>();
let singleSelectedId: number | null = null;
const galleryLabelColumns = NEURON_TABLE_COLUMNS.filter(
  column => column.key === "species" || column.key === "cholinergic",
);

function galleryTileLabel(neuron: NeuroMorphoNeuron): string {
  const values = galleryLabelColumns
    .map(column => column.value(neuron).trim())
    .filter(value => value && value !== "—");
  return values.join(" | ") || neuron.neuron_name;
}

function writeSingleMetadata(field: HTMLElement, value: string): void {
  if (galleryScroll.hidden) field.textContent = value;
  else singleMetadata.set(field, value);
}

function updateGallerySwcMetadata(): void {
  if (galleryScroll.hidden) return;
  const id = gallerySelectedId;
  const swc = id === null ? undefined : gallerySwcs.get(id);
  const state = id === null ? undefined : galleryStates.get(id);
  const message = id === null ? "Select a gallery tile."
    : state === "failed" ? "SWC download failed."
    : state === "loading" ? "Downloading SWC…"
    : galleryRun ? "SWC queued for download." : "SWC download paused.";
  const text = swc?.text ?? message;
  const analysis = swc?.analysis ?? message;
  if (swcTextEl.textContent !== text) swcTextEl.textContent = text;
  if (qaEl.textContent !== analysis) qaEl.textContent = analysis;
  resetGalleryView.disabled = !swc;
}

function selectGalleryNeuron(id: number | null): void {
  gallerySelectedId = id;
  markSelectedRow(id, true);
  updateGallerySwcMetadata();
  galleryMetadataAbort?.abort();
  const neuron = neurons.find(item => item.neuron_id === id);
  showNeuronRawJson(neuron ?? null);
  morphometryEl.textContent = neuron ? "Loading Morphometry…" : "Select a gallery tile.";
  if (!neuron) return;

  const { signal } = (galleryMetadataAbort = new AbortController());
  void fetchMorphometryById(neuron.neuron_id, { signal }).then(
    morphometry => {
      if (!signal.aborted) morphometryEl.textContent = formatMorphometry(morphometry);
    },
    () => {
      if (!signal.aborted) morphometryEl.textContent = "Morphometry unavailable for this selection.";
    },
  );
}

function showGallery(visible: boolean): void {
  if (visible === !galleryScroll.hidden) return;
  if (visible) {
    singleSelectedId = selectedId;
    for (const field of metadataFields) singleMetadata.set(field, field.textContent ?? "");
  }
  galleryScroll.hidden = !visible;
  viewerEl.hidden = visible;
  resetGalleryView.hidden = !visible;
  galleryWidthControl.hidden = !visible;
  toggleGallery.textContent = visible ? "Show single view" : "Show gallery";
  if (visible) {
    selectGalleryNeuron(gallerySelectedId);
  } else {
    galleryMetadataAbort?.abort();
    for (const [field, value] of singleMetadata) field.textContent = value;
    singleMetadata.clear();
    markSelectedRow(singleSelectedId);
    resetGalleryView.disabled = true;
  }
  renderStatus();
}

function clearGallery(): void {
  galleryRun?.abort();
  galleryRun = undefined;
  gallery?.dispose();
  gallery = undefined;
  gallerySelectedId = null;
  galleryStates.clear();
  gallerySwcs.clear();
  showGallery(false);
  toggleGallery.disabled = true;
  galleryStatus = "";
  galleryPaused = false;
  loadGallery.textContent = "Load gallery";
  stopGallery.disabled = true;
  retryGallery.disabled = true;
}

async function downloadGallery(retry: boolean): Promise<void> {
  if (galleryRun || !neurons.length) return;
  showGallery(true);
  toggleGallery.disabled = false;
  if (!gallery) {
    gallery = new SwcGrid(galleryHost, undefined, galleryScroll, id => {
      if (id === null || Number(id) !== gallerySelectedId) {
        selectGalleryNeuron(id === null ? null : Number(id));
      }
    });
    gallery.setBackground(themeToggle.checked ? VIEWER_BG_DARK : VIEWER_BG_LIGHT);
    gallery.setLineWidth(galleryLineWidthPx);
    for (const neuron of neurons) {
      const id = String(neuron.neuron_id);
      gallery.add(id, galleryTileLabel(neuron));
      gallery.setStatus(id, "Queued");
      galleryStates.set(neuron.neuron_id, "queued");
    }
  }
  const grid = gallery;
  if (retry) {
    for (const [id, state] of galleryStates) {
      if (state === "failed") {
        galleryStates.set(id, "queued");
        grid.setStatus(String(id), "Queued");
      }
    }
  }
  const run = new AbortController();
  galleryRun = run;
  loadGallery.disabled = true;
  stopGallery.disabled = false;
  retryGallery.disabled = true;

  const queue = neurons.filter(neuron => galleryStates.get(neuron.neuron_id) === "queued");
  const total = galleryStates.size;
  const report = () => {
    const states = [...galleryStates.values()];
    const loaded = states.filter(state => state === "loaded").length;
    const failed = states.filter(state => state === "failed").length;
    const failures = failed ? ` · ${failed} failed` : "";
    const paused = galleryPaused ? " · paused" : "";
    galleryStatus = `${loaded} of ${total} SWCs loaded${failures}${paused}`;
    renderStatus();
  };

  const worker = async () => {
    while (queue.length && !run.signal.aborted) {
      let next = 0;
      let nearest = Infinity;
      for (const [index, candidate] of queue.entries()) {
        const distance = grid.distanceFromViewport(String(candidate.neuron_id));
        if (distance < nearest) {
          next = index;
          nearest = distance;
        }
        if (distance === 0) break;
      }
      const [neuron] = queue.splice(next, 1);
      const id = String(neuron.neuron_id);
      galleryStates.set(neuron.neuron_id, "loading");
      grid.setStatus(id, "Downloading…");
      if (gallerySelectedId === neuron.neuron_id) updateGallerySwcMetadata();
      try {
        const swc = await fetchCngSwcText(neuron, { signal: run.signal });
        if (run.signal.aborted) break;
        const qa = grid.load(id, swc);
        gallerySwcs.set(neuron.neuron_id, {
          text: swc,
          analysis: formatQa(qa, `${neuron.neuron_name}.CNG.swc`),
        });
        galleryStates.set(neuron.neuron_id, "loaded");
      } catch (error) {
        if (run.signal.aborted) break;
        galleryStates.set(neuron.neuron_id, "failed");
        grid.setStatus(id, error instanceof Error ? error.message : "Download failed");
      }
      if (gallerySelectedId === neuron.neuron_id) updateGallerySwcMetadata();
      report();
    }
  };

  galleryPaused = false;
  report();
  updateGallerySwcMetadata();
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  if (galleryRun !== run) return;
  galleryRun = undefined;
  if (run.signal.aborted) {
    for (const [id, state] of galleryStates) {
      if (state === "loading") {
        galleryStates.set(id, "queued");
        grid.setStatus(String(id), "Paused");
      }
    }
  }
  stopGallery.disabled = true;
  const states = [...galleryStates.values()];
  galleryPaused = states.includes("queued");
  loadGallery.disabled = !galleryPaused;
  loadGallery.textContent = galleryPaused ? "Resume downloads" : "Load gallery";
  retryGallery.disabled = !states.includes("failed") || galleryPaused;
  report();
  updateGallerySwcMetadata();
}

loadGallery.addEventListener("click", () => void downloadGallery(false));
retryGallery.addEventListener("click", () => void downloadGallery(true));
stopGallery.addEventListener("click", () => galleryRun?.abort());

toggleGallery.addEventListener("click", () => showGallery(galleryScroll.hidden));
resetGalleryView.addEventListener("click", () => {
  if (gallerySelectedId !== null) gallery?.resetView(String(gallerySelectedId));
});
galleryLineWidth.addEventListener("change", () => {
  const width = galleryLineWidth.valueAsNumber;
  if (Number.isFinite(width)) {
    galleryLineWidthPx = Math.max(1, Math.min(12, Math.round(width)));
  }
  galleryLineWidth.value = String(galleryLineWidthPx);
  gallery?.setLineWidth(galleryLineWidthPx);
});
