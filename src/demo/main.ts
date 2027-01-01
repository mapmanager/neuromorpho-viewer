/**
 * Demo shell: PMID catalog → row select → SWC + morphometry → {@link SwcViewer}.
 * Not part of the reusable library API. Display controls live in viewer chrome.
 */

import {
  fetchCngSwcText,
  fetchMorphometryById,
  fetchNeuronsByPmid,
  formatMorphometry,
  neuronListLabel,
} from "../neuromorpho/api.ts";
import { fetchCitation } from "../neuromorpho/pubmed.ts";
import { CHOLINERGIC_COLUMN } from "../neuromorpho/cholinergic.ts";
import { neuronTableColumns } from "../neuromorpho/columns.ts";
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";
import { COMPARTMENT_LABELS, SwcGrid, SwcViewer, type SwcGridDisplay } from "../swc-viewer/index.ts";
import { mountAnalysis, type Collection } from "./analysis.ts";
import { mountLoadPrompt } from "./load-prompt.ts";
import { readLocalSwcs } from "./local-swcs.ts";
import { catalogCell, errorMessage } from "./analysis-run.ts";
import { EXAMPLE_PMIDS, exampleFromAddress, fetchExample, type ExamplePmid } from "./example.ts";
import { keepVersion, storeForOffline, updateWhenIdle } from "./offline.ts";
import { startTour } from "./tour.ts";
import { countVisit } from "./visits.ts";
import { checkSwc, parseSwc } from "../../packages/morphology-analysis/src/index.ts";

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Demo DOM node missing: ${selector}`);
  return el;
}

const viewerEl = requireEl<HTMLElement>("#viewer");
const appBody = requireEl<HTMLElement>("#app-body");
const sidebar = requireEl<HTMLElement>("#sidebar");
const sidebarDivider = requireEl<HTMLElement>("#sidebar-divider");
const plots = requireEl<HTMLElement>("#pooled-plots");
const plotsDivider = requireEl<HTMLElement>("#plots-divider");
const plotsToggle = requireEl<HTMLButtonElement>("#toggle-plots");

function bindPaneDivider(
  divider: HTMLElement, panel: HTMLElement, widthProperty: string, direction: 1 | -1, max: () => number,
): void {
  const width = () => panel.getBoundingClientRect().width;
  const resize = (px: number) => {
    appBody.style.setProperty(widthProperty, `${Math.max(0, Math.min(px, max()))}px`);
  };
  let dragX = 0;
  let dragWidth = 0;
  divider.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    dragX = event.clientX;
    dragWidth = width();
    divider.setPointerCapture(event.pointerId);
  });
  divider.addEventListener("pointermove", event => {
    if (divider.hasPointerCapture(event.pointerId)) {
      resize(dragWidth + direction * (event.clientX - dragX));
    }
  });
  divider.addEventListener("keydown", event => {
    switch (event.key) {
      case "ArrowLeft": resize(width() - direction * 24); break;
      case "ArrowRight": resize(width() + direction * 24); break;
      case "Home": resize(0); break;
      case "End": resize(max()); break;
      default: return;
    }
    event.preventDefault();
  });
  const observer = new ResizeObserver(() => {
    panel.inert = width() === 0;
    divider.setAttribute("aria-valuemin", "0");
    divider.setAttribute("aria-valuemax", String(Math.round(max())));
    divider.setAttribute("aria-valuenow", String(Math.round(width())));
    divider.setAttribute("aria-valuetext", `${Math.round(width())} pixels`);
  });
  observer.observe(appBody);
  observer.observe(panel);
  if (panel === plots) observer.observe(sidebar);
}

const toolRail = requireEl<HTMLElement>("#tool-rail");
bindPaneDivider(sidebarDivider, sidebar, "--sidebar-width", 1, () => appBody.clientWidth * 0.32);
bindPaneDivider(plotsDivider, plots, "--plots-width", -1, () => Math.max(0,
  appBody.getBoundingClientRect().width - toolRail.getBoundingClientRect().width
  - sidebar.getBoundingClientRect().width - sidebarDivider.getBoundingClientRect().width
  - plotsDivider.getBoundingClientRect().width));

const leftPanelButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(
  "#tool-rail button:not(#toggle-plots)",
)).map(button => ({
  button, panel: requireEl<HTMLElement>(`#${button.getAttribute("aria-controls")}`),
}));
function openLeftPanel(id: string | null): void {
  const open = leftPanelButtons.some(item => item.panel.id === id);
  for (const item of leftPanelButtons) {
    const active = item.panel.id === id;
    item.panel.hidden = !active;
    item.button.setAttribute("aria-expanded", String(active));
  }
  sidebar.hidden = sidebarDivider.hidden = !open;
  sidebar.scrollTop = 0;
}

function openPlots(open: boolean): void {
  plots.hidden = plotsDivider.hidden = !open;
  plotsToggle.setAttribute("aria-expanded", String(open));
}

for (const { button, panel } of leftPanelButtons) {
  button.addEventListener("click", () => {
    openLeftPanel(panel.hidden ? panel.id : null);
    syncShareUrl();
  });
}
plotsToggle.addEventListener("click", () => {
  openPlots(plots.hidden);
  syncShareUrl();
});
const fileInput = requireEl<HTMLInputElement>("#file");
const folderInput = requireEl<HTMLInputElement>("#folder");
const openButtons = [
  { button: requireEl<HTMLButtonElement>("#open-swc"), input: fileInput },
  { button: requireEl<HTMLButtonElement>("#open-folder"), input: folderInput },
];
const startScreen = requireEl<HTMLElement>("#start-screen");
const loadPrompt = mountLoadPrompt(requireEl<HTMLElement>("#load-prompt"), () => {
  startScreen.hidden = false;
  setStatus("");
});
const exampleButtons = document.querySelectorAll<HTMLButtonElement>("button[data-example]");
const qaEl = requireEl<HTMLElement>("#qa");
const morphometryEl = requireEl<HTMLElement>("#morphometry");
const morphometryDetails = requireEl<HTMLDetailsElement>("#morphometry-details");
const localAnalysisDetails = requireEl<HTMLDetailsElement>("#local-analysis-details");
const swcTextEl = requireEl<HTMLElement>("#swc-text");
const metaRawEl = requireEl<HTMLElement>("#meta-raw");
const statusEl = requireEl<HTMLElement>("#status");
const selectedNeuronEl = requireEl<HTMLElement>("#selected-neuron");
const fileSelectionEl = requireEl<HTMLElement>("#file-selection");
const collectionSummary = requireEl<HTMLElement>("#collection-summary");
const collectionPaper = requireEl<HTMLElement>("#collection-paper");
const pmidInput = requireEl<HTMLInputElement>("#pmid");
const fetchBtn = requireEl<HTMLButtonElement>("#fetch-pmid");
const tableHead = requireEl<HTMLTableSectionElement>("#neuron-table thead");
const tableBody = requireEl<HTMLTableSectionElement>("#neuron-table tbody");

const themeToggle = requireEl<HTMLInputElement>("#theme-toggle");
const VIEWER_BG_DARK = 0x0f172a;
const VIEWER_BG_LIGHT = 0xf1f5f9;

const viewer = new SwcViewer(viewerEl, { renderMode: "lines", lineWidthPx: 2 });
let singleSwc: { id: number; text: string; check: string } | undefined;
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
let collection: Collection | null = null;
/** SWC texts already in the page, for local files and examples. Other cells are downloaded when needed. */
let storedTexts: ReadonlyMap<number, string> = new Map();
let isExample = false;
let localCollections = 0;
let expectedCatalogSize = 0;

function syncShareUrl(): void {
  const url = new URL(window.location.href);
  const left = leftPanelButtons.find(item => !item.panel.hidden)?.panel.id;
  const state = {
    pmid: collection?.pmid,
    neuron: selectedId?.toString(),
    view: galleryScroll.hidden ? null : "gallery",
    panel: left?.replace(/-panel$/, ""),
    plots: plots.hidden ? null : "1",
    example: isExample ? collection?.pmid : null,
  };
  for (const [key, value] of Object.entries(state)) {
    if (collection?.pmid && value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  url.searchParams.delete("tour"); // Reloading or sharing the page should not start it again.
  if (url.href !== window.location.href) history.replaceState(null, "", url);
}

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

/** Describe one SWC file as the analysis engine reads it. */
function formatSwcCheck(text: string, name: string): string {
  try {
    const check = checkSwc(parseSwc(text));
    return [
      `file: ${name}`,
      `samples: ${check.nodeCount}`,
      `types: ${check.types.map(type => `${type}:${COMPARTMENT_LABELS[type] ?? `type ${type}`}`).join(", ")}`,
      `soma: ${check.somaKind.replace("_", "-")} (${check.somaPointCount} points${
        check.somaRadiusUm === null ? "" : `, radius ${check.somaRadiusUm} µm`})`,
      `cable_um: ${check.cableLengthUm.toFixed(1)}`,
      ...(check.warnings.length ? check.warnings.map(({ message }) => `warning: ${message}`) : ["warnings: none"]),
    ].join("\n");
  } catch (error) {
    return `file: ${name}\nunreadable: ${errorMessage(error)}\nThis file is skipped by the analyses.`;
  }
}

function setStatus(message: string, isError = false): void {
  viewerStatus = message;
  viewerStatusError = isError;
  renderStatus();
}

function renderStatus(): void {
  const inGallery = !galleryScroll.hidden;
  const progress = inGallery || galleryRun || galleryPaused ? galleryStatus : "";
  const isError = viewerStatusError && (!inGallery || !progress);
  const message = isError && progress ? `${viewerStatus} · ${progress}` : progress || viewerStatus;
  statusEl.classList.toggle("error", isError);
  if (statusEl.textContent === message) return;
  statusEl.textContent = message;
  statusEl.title = message;
}

/** Show the PMID of the loaded paper, linked to PubMed, and how many neurons it has. */
function showPaper(pmid: string): void {
  const link = document.createElement("a");
  link.href = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.title = "Open in PubMed";
  link.textContent = `PMID ${pmid}`;
  collectionSummary.replaceChildren(link, ` · ${neurons.length} neurons`);
  void showCitation(pmid);
}

/** Add the authors, year and title of the loaded paper. Without internet they are left out. */
async function showCitation(pmid: string): Promise<void> {
  const citation = await fetchCitation(pmid).catch(() => null);
  if (!citation || collection?.pmid !== pmid) return;
  const title = document.createElement("em");
  // PubMed marks up some titles, for example with <i>.
  title.textContent = new DOMParser().parseFromString(citation.title, "text/html").body.textContent;
  collectionPaper.replaceChildren(citation.reference, title);
  collectionPaper.hidden = false;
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

/** Show one SWC file and its check. Returns the number of samples the viewer could draw. */
function applySwcText(text: string, name: string): number {
  // Preserve viewer display state (tubes/lines, line width, scale bar, chrome).
  // loadSwcText rebuilds geometry and fits the camera to the new structure.
  const { nodeCount } = viewer.loadSwcText(text);
  qaEl.textContent = formatSwcCheck(text, name);
  swcTextEl.textContent = text;
  localAnalysisDetails.open = true;
  return nodeCount;
}

/** Whether the open cells are files from this computer. */
function isLocal(): boolean {
  return collection?.pmid === null;
}

/** Catalog columns of the open collection. */
function tableColumns(): ReturnType<typeof neuronTableColumns> {
  return neuronTableColumns(collection ? collection.pmid : "");
}

function sortedNeurons(): NeuroMorphoNeuron[] {
  if (!sortKey) return neurons.slice();
  const column = tableColumns().find((item) => item.key === sortKey);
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

/** Show the current sort in the catalog and the gallery. */
function applySort(): void {
  renderTableHeader();
  fillNeuronTable();
  gallery?.reorder(sortedNeurons().map(neuron => String(neuron.neuron_id)));
}

function renderTableHeader(): void {
  const columns = tableColumns();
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
    applySort();
  });
  row.append(indexTh);
  for (const column of columns) {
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
      applySort();
    });
    row.append(th);
  }
  tableHead.replaceChildren(row);
}

function fillNeuronTable(): void {
  const columns = tableColumns();
  const list = sortedNeurons();
  tableBody.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columns.length + 1;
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

    for (const column of columns) {
      const cell = document.createElement("td");
      const text = column.value(neuron);
      if (column.kind === "link" && isLocal()) {
        cell.textContent = "—";
      } else if (column.kind === "link") {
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
  fileSelectionEl.textContent = name || "No SWC selected.";
  analysis.refresh();
  for (const row of tableBody.querySelectorAll("tr[data-neuron-id]")) {
    if (!(row instanceof HTMLTableRowElement)) continue;
    const selected = Number(row.dataset.neuronId) === neuronId;
    row.classList.toggle("selected", selected);
    if (selected && reveal) row.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

/** Close the current collection and clear everything shown for it. */
function closeCollection(): void {
  selectAbort?.abort();
  metadataAbort?.abort();
  singleSwc = undefined;
  viewerEl.style.visibility = "hidden";
  collection = null;
  // Empty the catalog with the texts, so a local name can never be requested from NeuroMorpho.
  storedTexts = new Map();
  isExample = false;
  collectionPaper.hidden = true;
  neurons = [];
  expectedCatalogSize = 0;
  markSelectedRow(null);
  clearGallery();
  sortKey = null;
  sortDir = "asc";
  renderTableHeader();
  fillNeuronTable();
  showNeuronRawJson(null);
  clearMorphometry("Select a catalog neuron to load NeuroMorpho Measurements.");
  clearSwcText();
  qaEl.textContent = "No morphology loaded.";
}

async function onFetchPmid(restore?: { neuron: number; gallery: boolean }): Promise<void> {
  if (fetchBtn.disabled) return;
  const pmid = pmidInput.value.trim();
  if (!/^\d+$/.test(pmid)) { // Before closing the cells that are open.
    pmidInput.setCustomValidity("Enter a PMID, a number such as 27706253.");
    pmidInput.reportValidity();
    return;
  }
  fetchBtn.disabled = true;
  for (const { button } of openButtons) button.disabled = true;
  closeCollection();
  startScreen.hidden = true;
  keepVersion();
  setStatus(`Asking NeuroMorpho.Org for PMID ${pmid}…`);
  collectionSummary.textContent = `Fetching PMID ${pmid}…`;
  loadPrompt.wait(`Getting the cells of PMID ${pmid}`, "Asking NeuroMorpho.Org…");
  try {
    const result = await fetchNeuronsByPmid(pmid, {
      onPage: (listed, total) => loadPrompt.step(`${listed} of ${total} cells listed…`),
      onRetry: (attempt, retries) => loadPrompt.step(`No answer from NeuroMorpho.Org. Trying again (${attempt} of ${retries})…`),
    });
    if (!result.neurons.length) {
      collectionSummary.textContent = "No collection loaded.";
      setStatus(`No cells for PMID ${pmid}`, true);
      loadPrompt.fail(`No cells for PMID ${pmid}`, "NeuroMorpho.Org lists no cells for this paper. Check the number, or try another paper.",
        { aboutNeuroMorpho: true });
      return;
    }
    loadPrompt.hide();
    neurons = result.neurons;
    collection = { key: pmid, pmid }; // Before the table, whose columns depend on the PMID.
    renderTableHeader();
    fillNeuronTable();
    const total = result.page?.totalElements ?? neurons.length;
    expectedCatalogSize = total;
    showPaper(pmid);
    setStatus(total === neurons.length
      ? `${total} neurons found`
      : `${neurons.length} of ${total} neurons listed`);
    if (restore?.gallery && neurons.length) showGallery(true);
    if (restore && neurons.some(neuron => neuron.neuron_id === restore.neuron)) {
      selectNeuron(restore.neuron);
    } else if (restore?.neuron) {
      setStatus(`Neuron ${restore.neuron} is unavailable in PMID ${pmid}.`, true);
    }
    syncShareUrl();
  } catch (error) {
    collectionSummary.textContent = "No collection loaded.";
    setStatus(errorMessage(error), true);
    if (collection) return; // Listed, so the cells stay in view.
    loadPrompt.fail(`Could not get PMID ${pmid}`, errorMessage(error), {
      aboutNeuroMorpho: true,
      retry: () => {
        pmidInput.value = pmid;
        void onFetchPmid(restore);
      },
    });
  } finally {
    fetchBtn.disabled = false;
    for (const { button } of openButtons) button.disabled = false;
    if (collection) storeForOffline();
    syncGalleryControls();
    analysis.refresh();
  }
}

/** File name of a cell. Local cells are already named by their file. */
function swcFileName(neuron: NeuroMorphoNeuron): string {
  return isLocal() ? neuron.neuron_name : `${neuron.neuron_name}.CNG.swc`;
}

/** Text of a cell, already in the page or from NeuroMorpho. */
async function loadSwcText(neuron: NeuroMorphoNeuron, signal: AbortSignal): Promise<string> {
  return storedTexts.get(neuron.neuron_id) ?? await fetchCngSwcText(neuron, { signal });
}

async function showSelectedSwc(): Promise<void> {
  selectAbort?.abort();
  const neuron = neurons.find(item => item.neuron_id === selectedId);
  viewerEl.style.visibility = "hidden";
  if (!neuron) {
    clearSwcText("Select a catalog neuron.");
    qaEl.textContent = "Select a catalog neuron.";
    setStatus("Select a catalog neuron.");
    return;
  }
  if (singleSwc?.id === neuron.neuron_id) {
    swcTextEl.textContent = singleSwc.text;
    qaEl.textContent = singleSwc.check;
    viewerEl.style.visibility = "";
    setStatus("SWC loaded");
    return;
  }
  selectAbort = new AbortController();
  const { signal } = selectAbort;
  clearSwcText("Loading SWC…");
  qaEl.textContent = "Loading SWC…";
  setStatus("Loading SWC…");
  try {
    const text = gallerySwcs.get(neuron.neuron_id)?.text ?? await loadSwcText(neuron, signal);
    if (signal.aborted) return;
    if (!applySwcText(text, swcFileName(neuron))) throw new Error(`${neuron.neuron_name}: no SWC samples found.`);
    singleSwc = { id: neuron.neuron_id, text, check: qaEl.textContent ?? "" };
    analysis.refresh();
    viewerEl.style.visibility = "";
    setStatus("SWC loaded");
  } catch (error) {
    if (signal.aborted) return;
    clearSwcText("SWC unavailable for this selection.");
    qaEl.textContent = "SWC unavailable for this selection.";
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

/** Open local SWC files as the current collection. Nothing is uploaded. */
async function openLocalSwcs(files: File[]): Promise<void> {
  if (fetchBtn.disabled) return;
  keepVersion();
  try {
    const local = await readLocalSwcs(files);
    if (!local.neurons.length) throw new Error("No .swc files found.");
    if (fetchBtn.disabled) return; // A PMID fetch started while the files were read.
    closeCollection();
    loadPrompt.hide();
    neurons = local.neurons;
    storedTexts = local.texts;
    localCollections += 1;
    collection = { key: `local:${localCollections}`, pmid: null };
    expectedCatalogSize = neurons.length;
    startScreen.hidden = true;
    collectionSummary.textContent = `${neurons.length} local SWC file(s)`;
    renderTableHeader();
    fillNeuronTable();
    setStatus(`${neurons.length} SWC file(s) opened`);
    storeForOffline();
    syncGalleryControls();
    analysis.refresh();
    if (neurons.length === 1) selectNeuron(neurons[0].neuron_id);
    else syncShareUrl();
  } catch (error) {
    setStatus(errorMessage(error), true);
  }
}

/** Show an example's downloaded share on its button. Null means not started, and "done" restores the button. */
function showExampleProgress(pmid: ExamplePmid, share: number | null | "done"): void {
  for (const button of exampleButtons) {
    if (button.dataset.example !== pmid) continue;
    if (share === "done") {
      button.textContent = button.dataset.label ?? button.textContent;
      delete button.dataset.loading;
      button.style.minWidth = "";
      continue;
    }
    if (button.dataset.loading === undefined) {
      button.dataset.label = button.textContent ?? "";
      button.dataset.loading = "";
      button.style.minWidth = `${button.offsetWidth}px`; // Keeps the page still while the text changes.
    }
    const percent = `${Math.round((share ?? 0) * 100)}%`;
    button.style.setProperty("--progress", percent);
    button.textContent = share === null ? "Loading…" : share < 1 ? `Loading… ${percent}` : "Opening…";
  }
}

/** Open a stored example with its gallery and finished analysis. */
async function openExample(pmid: ExamplePmid, neuronId?: number): Promise<void> {
  if (fetchBtn.disabled) return;
  const setLoading = (loading: boolean) => {
    fetchBtn.disabled = loading;
    for (const { button } of openButtons) button.disabled = loading;
    for (const button of exampleButtons) button.disabled = loading;
    showExampleProgress(pmid, loading ? null : "done");
  };
  keepVersion();
  setLoading(true);
  setStatus("Loading the example…");
  try {
    const example = await fetchExample(import.meta.env.BASE_URL, pmid, share => showExampleProgress(pmid, share));
    closeCollection();
    loadPrompt.hide();
    neurons = example.neurons;
    storedTexts = new Map(neurons.map((neuron, index) => [neuron.neuron_id, example.texts[index]]));
    collection = { key: pmid, pmid };
    pmidInput.value = pmid;
    isExample = true;
    expectedCatalogSize = neurons.length;
    startScreen.hidden = true;
    showPaper(pmid);
    renderTableHeader();
    fillNeuronTable();
    setLoading(false);
    analysis.refresh();
    analysis.addRun("example", example.run);
    void downloadGallery(false).then(storeForOffline);
    if (neurons.some(neuron => neuron.neuron_id === neuronId)) selectNeuron(neuronId!);
  } catch (error) {
    const message = error instanceof TypeError // How `fetch` reports a lost connection.
      ? "The download did not finish. You may be offline." : errorMessage(error);
    setStatus(message, true);
    startScreen.hidden = true;
    loadPrompt.fail("Could not get the example", message, {
      aboutNeuroMorpho: false,
      retry: () => {
        startScreen.hidden = false; // Its button shows the progress.
        void openExample(pmid, neuronId);
      },
    });
  } finally {
    setLoading(false);
  }
}

for (const button of exampleButtons) {
  const pmid = EXAMPLE_PMIDS.find(item => item === button.dataset.example);
  if (!pmid) throw new Error(`No example for PMID ${button.dataset.example}`);
  button.addEventListener("click", () => void openExample(pmid));
}
// The link reloads the page. A paper or example reopens with Back, but local files and unsaved runs do not.
requireEl<HTMLAnchorElement>("#home").addEventListener("click", event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return; // Opens another tab or window.
  const losses = [
    ...(collection && isLocal() ? ["the files you opened"] : []),
    ...(analysis.hasUnsavedRuns() ? ["analysis runs you have not saved"] : []),
  ];
  if (losses.length && !window.confirm(`Go back to the start screen? This closes ${losses.join(" and ")}.`)) {
    event.preventDefault();
  }
});
requireEl<HTMLButtonElement>("#start-pmid").addEventListener("click", () => pmidInput.select());
requireEl<HTMLButtonElement>("#start-folder").addEventListener("click", () => folderInput.click());

for (const { button, input } of openButtons) {
  button.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const files = Array.from(input.files ?? []);
    input.value = ""; // Allow the same choice to be opened again.
    if (files.length) void openLocalSwcs(files);
  });
}

tableBody.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const row = target.closest("tr[data-neuron-id]");
  if (!(row instanceof HTMLTableRowElement)) return;
  const id = Number(row.dataset.neuronId);
  if (!Number.isFinite(id) || id <= 0) return;
  selectNeuron(id, "catalog");
});

fetchBtn.addEventListener("click", () => {
  void onFetchPmid();
});
pmidInput.addEventListener("input", () => pmidInput.setCustomValidity(""));
pmidInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    void onFetchPmid();
  }
});
themeToggle.addEventListener("change", () => {
  applyTheme(themeToggle.checked);
  analysis.syncTheme();
});

renderTableHeader();
fillNeuronTable();

const loadGallery = requireEl<HTMLButtonElement>("#load-gallery");
const stopGallery = requireEl<HTMLButtonElement>("#stop-gallery");
const retryGallery = requireEl<HTMLButtonElement>("#retry-gallery");
const viewSwitch = requireEl<HTMLElement>("#view-switch");
const singleViewButton = requireEl<HTMLButtonElement>("#single-view");
const galleryViewButton = requireEl<HTMLButtonElement>("#gallery-view");
const galleryProgress = requireEl<HTMLProgressElement>("#gallery-progress");
const viewPrompt = requireEl<HTMLElement>("#view-prompt");
const promptGallery = requireEl<HTMLButtonElement>("#prompt-gallery");
const galleryOptions = requireEl<HTMLElement>("#gallery-options");
const galleryScroll = requireEl<HTMLElement>("#gallery-scroll");
const galleryHost = requireEl<HTMLDivElement>("#swc-gallery");
type GalleryState = "queued" | "loading" | "loaded" | "failed";
/** Gallery options, kept when another collection is opened. */
let galleryDisplay: Partial<SwcGridDisplay> = {};
let galleryRun: AbortController | undefined;
const galleryStates = new Map<number, GalleryState>();
const gallerySwcs = new Map<number, { text: string; check: string }>();
let metadataAbort: AbortController | undefined;
function galleryTileLabel(neuron: NeuroMorphoNeuron): string {
  const values = tableColumns()
    .filter(column => column.key === "species" || column.key === CHOLINERGIC_COLUMN)
    .map(column => column.value(neuron).trim())
    .filter(value => value && value !== "—");
  return values.join(" | ") || neuron.neuron_name;
}

function updateGallerySwcMetadata(): void {
  if (galleryScroll.hidden) return;
  const id = selectedId;
  const swc = id === null ? undefined : gallerySwcs.get(id);
  const state = id === null ? undefined : galleryStates.get(id);
  const message = id === null ? "Select a gallery tile."
    : state === "failed" ? "SWC download failed."
    : state === "loading" ? "Downloading SWC…"
    : state === "queued" && galleryPaused ? "SWC download paused."
    : galleryRun ? "SWC queued for download." : "SWC not downloaded.";
  const text = swc?.text ?? message;
  const check = swc?.check ?? message;
  if (swcTextEl.textContent !== text) swcTextEl.textContent = text;
  if (qaEl.textContent !== check) qaEl.textContent = check;
}

/**
 * Select one neuron in the catalog, viewer, gallery and plot.
 * @param origin - Where the choice was made. That view already shows the neuron, so it does not scroll.
 */
function selectNeuron(id: number | null, origin: "catalog" | "gallery" | "other" = "other"): void {
  const changed = selectedId !== id;
  markSelectedRow(id, origin !== "catalog");
  gallery?.select(id === null ? null : String(id), !galleryScroll.hidden && origin !== "gallery");
  analysis.highlight();
  if (galleryScroll.hidden) void showSelectedSwc();
  else {
    updateGallerySwcMetadata();
    if (changed && !galleryStatus) void previewGallerySelection(id);
  }
  syncGalleryControls();
  syncShareUrl();
  if (!changed) return;

  metadataAbort?.abort();
  const neuron = neurons.find(item => item.neuron_id === id);
  showNeuronRawJson(isLocal() ? null : neuron ?? null);
  if (neuron && isLocal()) {
    morphometryEl.textContent = "Only available for NeuroMorpho cells.";
    return;
  }
  morphometryEl.textContent = neuron ? "Loading Morphometry…" : "Select a catalog row or gallery tile.";
  if (!neuron) return;

  const { signal } = (metadataAbort = new AbortController());
  void fetchMorphometryById(neuron.neuron_id, { signal }).then(
    morphometry => {
      if (signal.aborted) return;
      morphometryEl.textContent = formatMorphometry(morphometry);
      if (galleryScroll.hidden) morphometryDetails.open = true;
    },
    () => {
      if (!signal.aborted) morphometryEl.textContent = "Morphometry unavailable for this selection.";
    },
  );
}

function showGallery(visible: boolean): void {
  if (visible === !galleryScroll.hidden) return;
  galleryScroll.hidden = !visible;
  viewerEl.hidden = visible;
  galleryOptions.hidden = !visible;
  if (visible) {
    selectAbort?.abort();
    ensureGallery();
    if (selectedId !== null) gallery?.select(String(selectedId), true);
    updateGallerySwcMetadata();
  } else {
    void showSelectedSwc();
  }
  renderStatus();
  syncGalleryControls();
  if (collection) syncShareUrl();
}

function clearGallery(): void {
  galleryRun?.abort();
  galleryRun = undefined;
  galleryDisplay = gallery?.getDisplay() ?? galleryDisplay;
  gallery?.dispose();
  gallery = undefined;
  galleryStates.clear();
  gallerySwcs.clear();
  showGallery(false);
  galleryStatus = "";
  galleryPaused = false;
  syncGalleryControls();
}

function ensureGallery(): SwcGrid {
  if (!gallery) {
    gallery = new SwcGrid(galleryHost, undefined, galleryScroll, id => {
      if (id === null || Number(id) !== selectedId) selectNeuron(id === null ? null : Number(id), "gallery");
    });
    gallery.setBackground(themeToggle.checked ? VIEWER_BG_DARK : VIEWER_BG_LIGHT);
    gallery.setDisplay(galleryDisplay);
    gallery.showOptions(galleryOptions);
    for (const neuron of sortedNeurons()) {
      const id = String(neuron.neuron_id);
      gallery.add(id, galleryTileLabel(neuron));
      gallery.setStatus(id, "Not loaded");
      galleryStates.set(neuron.neuron_id, "queued");
    }
  }
  return gallery;
}

/** Match the view switch, download buttons and empty-view prompt to the current state. */
function syncGalleryControls(): void {
  const hasCatalog = !fetchBtn.disabled && neurons.length > 0;
  const inGallery = !galleryScroll.hidden;
  const hasTexts = gallerySwcs.size === neurons.length || storedTexts.size === neurons.length;
  const allCells = `${hasTexts || galleryRun ? "Show" : "Load"} all ${neurons.length} cells`;
  viewSwitch.hidden = !hasCatalog;
  singleViewButton.setAttribute("aria-pressed", String(!inGallery));
  galleryViewButton.setAttribute("aria-pressed", String(inGallery));
  // A gallery reopened from a link waits for this button before downloading everything.
  loadGallery.hidden = !hasCatalog || !!galleryRun || !(galleryPaused || (inGallery && !galleryStatus));
  loadGallery.textContent = galleryPaused ? "Resume" : allCells;
  stopGallery.hidden = !galleryRun;
  galleryProgress.hidden = !galleryRun && !galleryPaused;
  retryGallery.hidden = !hasCatalog || !!galleryRun || galleryPaused
    || ![...galleryStates.values()].includes("failed");
  viewPrompt.hidden = !hasCatalog || inGallery || selectedId !== null;
  promptGallery.textContent = allCells;
}

/** Switch to the gallery, starting its downloads the first time. */
function openGallery(): void {
  if (galleryStatus) showGallery(true);
  else if (galleryScroll.hidden) void downloadGallery(false);
}

function storeGallerySwc(grid: SwcGrid, neuron: NeuroMorphoNeuron, swc: string): void {
  grid.load(String(neuron.neuron_id), swc);
  gallerySwcs.set(neuron.neuron_id, {
    text: swc,
    check: formatSwcCheck(swc, swcFileName(neuron)),
  });
  galleryStates.set(neuron.neuron_id, "loaded");
  analysis.refresh();
}

// Before bulk loading, a restored gallery can fetch just the selected cell.
async function previewGallerySelection(id: number | null): Promise<void> {
  selectAbort?.abort();
  const ready = `${neurons.length} neurons listed`;
  const neuron = neurons.find(item => item.neuron_id === id);
  if (id === null || !neuron || !gallery || gallerySwcs.has(id)) {
    setStatus(ready);
    return;
  }
  const grid = gallery;
  const { signal } = (selectAbort = new AbortController());
  const tileId = String(id);
  signal.addEventListener("abort", () => {
    if (gallery === grid && galleryStates.get(id) === "loading") {
      galleryStates.set(id, "queued");
      grid.setStatus(tileId, "Not loaded");
    }
  }, { once: true });
  setStatus("Loading selected SWC…");
  grid.setStatus(tileId, "Downloading…");
  galleryStates.set(id, "loading");
  updateGallerySwcMetadata();
  try {
    const swc = singleSwc?.id === id ? singleSwc.text : await loadSwcText(neuron, signal);
    if (signal.aborted) return;
    storeGallerySwc(grid, neuron, swc);
    setStatus(ready);
  } catch (error) {
    if (signal.aborted) return;
    galleryStates.set(id, "queued");
    grid.setStatus(tileId, "Download failed");
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    if (!signal.aborted) updateGallerySwcMetadata();
  }
}

async function downloadGallery(retry: boolean): Promise<void> {
  if (galleryRun || !neurons.length || fetchBtn.disabled) return;
  const grid = ensureGallery();
  showGallery(true);
  if (!galleryStatus) selectAbort?.abort();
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
  syncGalleryControls();

  const queue = neurons.filter(neuron => galleryStates.get(neuron.neuron_id) === "queued");
  const total = galleryStates.size;
  const report = () => {
    const states = [...galleryStates.values()];
    const loaded = states.filter(state => state === "loaded").length;
    const failed = states.filter(state => state === "failed").length;
    const failures = failed ? ` · ${failed} failed` : "";
    const paused = galleryPaused ? " · paused" : "";
    galleryProgress.max = total;
    galleryProgress.value = loaded;
    galleryStatus = `${loaded} of ${total} SWCs loaded${failures}${paused}`;
    renderStatus();
  };

  let lastPause = -Infinity; // Shared, and the first cell pauses, which shows the page at once.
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
      if (selectedId === neuron.neuron_id) updateGallerySwcMetadata();
      try {
        const swc = singleSwc?.id === neuron.neuron_id
          ? singleSwc.text : await loadSwcText(neuron, run.signal);
        if (run.signal.aborted) break;
        storeGallerySwc(grid, neuron, swc);
      } catch (error) {
        if (run.signal.aborted) break;
        galleryStates.set(neuron.neuron_id, "failed");
        grid.setStatus(id, error instanceof Error ? error.message : "Download failed");
      }
      if (selectedId === neuron.neuron_id) updateGallerySwcMetadata();
      report();
      // Cells already in the page need no download, so let the browser draw now and then.
      if (performance.now() - lastPause > 250) {
        await new Promise(resolve => setTimeout(resolve));
        lastPause = performance.now();
      }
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
  const states = [...galleryStates.values()];
  galleryPaused = states.includes("queued");
  syncGalleryControls();
  report();
  updateGallerySwcMetadata();
}

loadGallery.addEventListener("click", () => void downloadGallery(false));
retryGallery.addEventListener("click", () => void downloadGallery(true));
stopGallery.addEventListener("click", () => galleryRun?.abort());

singleViewButton.addEventListener("click", () => showGallery(false));
galleryViewButton.addEventListener("click", openGallery);
promptGallery.addEventListener("click", () => {
  if (galleryPaused) void downloadGallery(false);
  else openGallery();
});

const analysis = mountAnalysis({ sourceFor: scope => {
  if (!collection || !neurons.length) return { reason: "Fetch a PMID or open SWC files first." };
  const { pmid } = collection;
  const textOf = (id: number) => storedTexts.get(id) ?? gallerySwcs.get(id)?.text
    ?? (singleSwc?.id === id ? singleSwc.text : undefined);
  if (scope === "selected") {
    const neuron = neurons.find(item => item.neuron_id === selectedId);
    if (!neuron) return { reason: "Select an SWC in the catalog or gallery." };
    const text = textOf(neuron.neuron_id);
    if (text === undefined) return { reason: "Wait for the selected SWC to load." };
    return { collection, cells: [catalogCell(neuron, text, pmid)] };
  }
  if (neurons.length !== expectedCatalogSize) {
    return { reason: `The catalog is incomplete (${neurons.length} of ${expectedCatalogSize} neurons).` };
  }
  const cells = neurons.flatMap(neuron => {
    const text = textOf(neuron.neuron_id);
    return text === undefined ? [] : [catalogCell(neuron, text, pmid)];
  });
  if (cells.length !== neurons.length) {
    return { reason: `Open the gallery to load every cell first (${cells.length} of ${neurons.length} SWCs ready).` };
  }
  return { collection, cells };
}, currentCollection: () => collection, revealResults: () => {
  openPlots(true);
  syncShareUrl();
}, selectedNeuron: () => selectedId, selectNeuron });
analysis.refresh();

const sharedState = new URLSearchParams(window.location.search);
const sharedPmid = sharedState.get("pmid");
const sharedExample = exampleFromAddress(sharedState.get("example"));
if (sharedExample || (sharedPmid && /^\d+$/.test(sharedPmid))) {
  const panel = sharedState.get("panel");
  openLeftPanel(panel ? `${panel}-panel` : null);
  const neuron = Number(sharedState.get("neuron"));
  if (sharedExample) {
    void openExample(sharedExample, neuron).then(() => {
      if (sharedState.get("tour") !== "1" || !isExample) return;
      return startTour(panel => panel === "pooled-plots" ? openPlots(true) : openLeftPanel(panel));
    }).catch(error => setStatus(`The tour is unavailable: ${errorMessage(error)}`, true));
  } else {
    pmidInput.value = sharedPmid!;
    openPlots(sharedState.get("plots") === "1");
    void onFetchPmid({ neuron, gallery: sharedState.get("view") === "gallery" });
  }
}
void updateWhenIdle(); // After the links above, whose cells keep this version.

countVisit();
