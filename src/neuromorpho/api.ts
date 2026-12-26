import { CHOLINERGIC_COLUMN, cholinergicLabel, hasCholinergicLabels } from "./cholinergic.ts";
import type {
  NeuroMorphoMorphometry,
  NeuroMorphoNeuron,
  NeuroMorphoSelectResponse,
} from "./types.ts";

/**
 * NeuroMorpho origin for API + SWC downloads.
 * Dev uses the Vite `/nmo-api` proxy (see vite.config.ts). Production static
 * builds call https://neuromorpho.org directly (may be blocked by CORS).
 */
export const NMO_PROXY_PREFIX = import.meta.env.DEV
  ? "/nmo-api"
  : "https://neuromorpho.org";

const API_PMID_FIELD = "reference_pmid";

export function neuronListLabel(neuron: NeuroMorphoNeuron): string {
  const species = neuron.species?.trim() || "?";
  return `${neuron.neuron_id} · ${species} · ${neuron.neuron_name}`;
}

/** Public NeuroMorpho detail page for one neuron (not the JSON API). */
export function neuronInfoUrl(neuron: NeuroMorphoNeuron): string {
  const url = new URL("https://neuromorpho.org/neuron_info.jsp");
  url.searchParams.set("neuron_name", neuron.neuron_name);
  return url.toString();
}

function joinList(value: string[] | null | undefined): string {
  return value?.length ? value.join(", ") : "—";
}

export type NeuronTableColumn = {
  key: string;
  label: string;
  value: (neuron: NeuroMorphoNeuron) => string;
  /** When set, the catalog renders an external link using `value` as the href. */
  kind?: "text" | "link";
};

/** Catalog columns shared by every collection. */
const NEURON_TABLE_COLUMNS: ReadonlyArray<NeuronTableColumn> = [
  {
    key: "nmo",
    label: "NMO",
    kind: "link",
    value: (n) => neuronInfoUrl(n),
  },
  { key: "neuron_id", label: "neuron_id", value: (n) => String(n.neuron_id) },
  { key: "neuron_name", label: "neuron_name", value: (n) => n.neuron_name },
  { key: "archive", label: "archive", value: (n) => n.archive },
  { key: "species", label: "species", value: (n) => n.species ?? "—" },
  { key: "strain", label: "strain", value: (n) => n.strain ?? "—" },
  {
    key: "brain_region",
    label: "brain_region",
    value: (n) => joinList(n.brain_region),
  },
  {
    key: "cell_type",
    label: "cell_type",
    value: (n) => joinList(n.cell_type),
  },
];

/** Catalog column for the one paper with Ch+/Ch- labels. See cholinergic.ts. */
const CHOLINERGIC_TABLE_COLUMN: NeuronTableColumn = {
  key: "cholinergic",
  label: CHOLINERGIC_COLUMN,
  value: (n) => cholinergicLabel(n) ?? "—",
};

/**
 * Catalog columns for one collection.
 * @param pmid - PMID the collection was fetched with, or null for local files.
 */
export function neuronTableColumns(pmid: string | null): readonly NeuronTableColumn[] {
  if (!hasCholinergicLabels(pmid)) return NEURON_TABLE_COLUMNS;
  return NEURON_TABLE_COLUMNS.flatMap((column) =>
    column.key === "strain" ? [column, CHOLINERGIC_TABLE_COLUMN] : [column]);
}

export function cngSwcPath(neuron: NeuroMorphoNeuron): string {
  const archive = String(neuron.archive).toLowerCase();
  const name = neuron.neuron_name;
  return `${NMO_PROXY_PREFIX}/dableFiles/${archive}/CNG%20version/${encodeURIComponent(name)}.CNG.swc`;
}

/**
 * Query NeuroMorpho `/api/neuron/select` by journal PMID (`reference_pmid`).
 * Mirrors `fetch_neuromorpho.py` primary path (no study-specific archive fallback).
 */
export async function fetchNeuronsByPmid(
  pmid: string,
  options: { size?: number; signal?: AbortSignal } = {}
): Promise<{ neurons: NeuroMorphoNeuron[]; page?: NeuroMorphoSelectResponse["page"] }> {
  const trimmed = pmid.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`PMID must be digits only, got ${JSON.stringify(pmid)}`);
  }

  const size = options.size ?? 200;
  const url = new URL(`${NMO_PROXY_PREFIX}/api/neuron/select`, window.location.origin);
  url.searchParams.set("q", `${API_PMID_FIELD}:${trimmed}`);
  url.searchParams.set("size", String(size));

  const neurons = new Map<number, NeuroMorphoNeuron>();
  let firstPage: NeuroMorphoSelectResponse["page"];
  let pageIndex = 0;
  let pageCount = 1;
  while (pageIndex < pageCount) {
    url.searchParams.set("page", String(pageIndex));
    const response = await fetch(url, {
      signal: options.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`NeuroMorpho select failed: HTTP ${response.status} (page ${pageIndex + 1})`);
    }
    const data = (await response.json()) as NeuroMorphoSelectResponse;
    if (pageIndex === 0) {
      firstPage = data.page;
      const pageSize = firstPage?.size || size;
      pageCount = firstPage?.totalPages ?? Math.ceil((firstPage?.totalElements ?? 0) / pageSize);
    }
    for (const neuron of data._embedded?.neuronResources ?? []) {
      neurons.set(neuron.neuron_id, neuron);
    }
    pageIndex += 1;
  }
  return { neurons: [...neurons.values()], page: firstPage };
}

/** Download one standardized `.CNG.swc` text for a neuron resource. */
export async function fetchCngSwcText(
  neuron: NeuroMorphoNeuron,
  options: { signal?: AbortSignal } = {}
): Promise<string> {
  const response = await fetch(cngSwcPath(neuron), { signal: options.signal });
  if (!response.ok) {
    throw new Error(
      `SWC download failed for ${neuron.neuron_name}: HTTP ${response.status}`
    );
  }
  return response.text();
}

/** Fetch NeuroMorpho Measurements for one neuron id. */
export async function fetchMorphometryById(
  neuronId: number,
  options: { signal?: AbortSignal } = {}
): Promise<NeuroMorphoMorphometry> {
  if (!Number.isInteger(neuronId) || neuronId <= 0) {
    throw new Error(`Invalid neuron_id: ${neuronId}`);
  }
  const response = await fetch(`${NMO_PROXY_PREFIX}/api/morphometry/id/${neuronId}`, {
    signal: options.signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Morphometry failed for id ${neuronId}: HTTP ${response.status}`);
  }
  return (await response.json()) as NeuroMorphoMorphometry;
}

/** Website-like labels for `/api/morphometry` fields. */
const MORPHOMETRY_FIELDS: ReadonlyArray<{ key: keyof NeuroMorphoMorphometry; label: string; unit?: string }> = [
  { key: "soma_Surface", label: "Soma Surface", unit: "μm²" },
  { key: "n_stems", label: "Number of Stems" },
  { key: "n_bifs", label: "Number of Bifurcations" },
  { key: "n_branch", label: "Number of Branches" },
  { key: "width", label: "Overall Width", unit: "μm" },
  { key: "height", label: "Overall Height", unit: "μm" },
  { key: "depth", label: "Overall Depth", unit: "μm" },
  { key: "diameter", label: "Average Diameter", unit: "μm" },
  { key: "length", label: "Total Length", unit: "μm" },
  { key: "surface", label: "Total Surface", unit: "μm²" },
  { key: "volume", label: "Total Volume", unit: "μm³" },
  { key: "eucDistance", label: "Max Euclidean Distance", unit: "μm" },
  { key: "pathDistance", label: "Max Path Distance", unit: "μm" },
  { key: "branch_Order", label: "Max Branch Order" },
  { key: "contraction", label: "Average Contraction" },
  { key: "fragmentation", label: "Total Fragmentation" },
  { key: "partition_asymmetry", label: "Partition Asymmetry" },
  { key: "pk_classic", label: "Average Rall's Ratio" },
  { key: "bif_ampl_local", label: "Average Bifurcation Angle Local", unit: "°" },
  { key: "bif_ampl_remote", label: "Average Bifurcation Angle Remote", unit: "°" },
  { key: "fractal_Dim", label: "Fractal Dimension" },
];

function formatMorphometryValue(value: unknown, unit?: string): string {
  if (value === null || value === undefined || value === "") return "N/A";
  if (typeof value === "number" && Number.isFinite(value)) {
    const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
    return unit ? `${text} ${unit}` : text;
  }
  return String(value);
}

export function formatMorphometry(m: NeuroMorphoMorphometry): string {
  return MORPHOMETRY_FIELDS.map(({ key, label, unit }) => {
    return `${label}: ${formatMorphometryValue(m[key], unit)}`;
  }).join("\n");
}

export function formatNeuronMetadata(neuron: NeuroMorphoNeuron): string {
  const rows = NEURON_TABLE_COLUMNS.filter((column) => column.kind !== "link").map(
    (column) => `${column.key}: ${column.value(neuron)}`
  );
  rows.push(
    `nmo_url: ${neuronInfoUrl(neuron)}`,
    `reference_pmid: ${joinList(neuron.reference_pmid)}`,
    `reference_doi: ${joinList(neuron.reference_doi)}`
  );
  return rows.join("\n");
}
