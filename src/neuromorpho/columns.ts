/** Names, labels and descriptions of the neuron table's columns, shared by the table and the plots. */
import { CHOLINERGIC_COLUMN, cholinergicLabel, hasCholinergicLabels } from "./cholinergic.ts";
import type { NeuroMorphoNeuron } from "./types.ts";

/** How one column is described to people. Its name is the key in {@link catalogSchema}. */
type CatalogColumnSchema = { readonly label: string; readonly description: string };

/** Every column that describes a cell, keyed by the name used in saved runs and CSV files. */
export const catalogSchema = {
  neuron_id: { label: "Neuron ID", description: "NeuroMorpho.Org's number for the cell, or its position among your own files." },
  neuron_name: { label: "Neuron name", description: "NeuroMorpho.Org's name for the cell, or the file name." },
  archive: { label: "Archive", description: "NeuroMorpho.Org collection the cell belongs to." },
  folder: { label: "Folder", description: "Folder holding the file." },
  species: { label: "Species", description: "Species, as listed by NeuroMorpho.Org." },
  strain: { label: "Strain", description: "Strain, as listed by NeuroMorpho.Org." },
  [CHOLINERGIC_COLUMN]: { label: CHOLINERGIC_COLUMN, description: "Cholinergic (Ch+) or not (Ch-), as listed by NeuroMorpho.Org." },
  brain_region: { label: "Brain region", description: "Brain region, from general to specific." },
  cell_type: { label: "Cell type", description: "Cell type, from general to specific." },
} as const satisfies Record<string, CatalogColumnSchema>;

/** Name of a column that describes a cell. */
export type CatalogColumn = keyof typeof catalogSchema;

/**
 * Columns that describe the cells of a collection, in table order. Local files only have a name and a folder.
 * @param pmid - PMID the collection was fetched with, or null for local files.
 */
export function catalogColumnsFor(pmid: string | null): CatalogColumn[] {
  if (pmid === null) return ["neuron_id", "neuron_name", "folder"];
  return (Object.keys(catalogSchema) as CatalogColumn[])
    .filter(name => name !== "folder" && (name !== CHOLINERGIC_COLUMN || hasCholinergicLabels(pmid)));
}

/** Public NeuroMorpho detail page for one neuron (not the JSON API). */
function neuronInfoUrl(neuron: NeuroMorphoNeuron): string {
  const url = new URL("https://neuromorpho.org/neuron_info.jsp");
  url.searchParams.set("neuron_name", neuron.neuron_name);
  return url.toString();
}

function joinList(value: string[] | null | undefined): string {
  return value?.length ? value.join(", ") : "—";
}

const text = (value: string | null | undefined): string => value ?? "—";

/** Text shown for each column. Local files keep their folder in `archive`. */
const cellText: Record<CatalogColumn, (neuron: NeuroMorphoNeuron) => string> = {
  neuron_id: neuron => String(neuron.neuron_id),
  neuron_name: neuron => neuron.neuron_name,
  archive: neuron => neuron.archive,
  folder: neuron => neuron.archive,
  species: neuron => text(neuron.species),
  strain: neuron => text(neuron.strain),
  [CHOLINERGIC_COLUMN]: neuron => text(cholinergicLabel(neuron)),
  brain_region: neuron => joinList(neuron.brain_region),
  cell_type: neuron => joinList(neuron.cell_type),
};

/** One column of the neuron table. */
export type NeuronTableColumn = {
  key: CatalogColumn | "nmo";
  label: string;
  value: (neuron: NeuroMorphoNeuron) => string;
  /** When set, the catalog renders an external link using `value` as the href. */
  kind?: "text" | "link";
};

/**
 * Columns of the neuron table for one collection. Local files show their folder in place of an archive.
 * @param pmid - PMID the collection was fetched with, or null for local files.
 */
export function neuronTableColumns(pmid: string | null): readonly NeuronTableColumn[] {
  const names = catalogColumnsFor(pmid ?? "").map(name => name === "archive" && pmid === null ? "folder" : name);
  return [
    { key: "nmo", label: "NMO", kind: "link", value: neuronInfoUrl },
    ...names.map((name): NeuronTableColumn => ({ key: name, label: catalogSchema[name].label, value: cellText[name] })),
  ];
}
