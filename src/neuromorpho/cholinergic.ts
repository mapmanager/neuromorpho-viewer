/**
 * Special case for one paper: Ch+/Ch- labels for PMID 39576005.
 *
 * The viewer is general purpose and treats every collection the same, except this one.
 * The paper compares cholinergic (Ch+) with non-cholinergic (Ch-) neurons. NeuroMorpho has
 * no field for that, only entries in the free-form `cell_type` list, so we read them here.
 * For this PMID the label adds a catalog column, gallery tile text, and a plot column and
 * filter, and cohort plots open on Ch+ as in the paper.
 *
 * Other PMIDs and local files get none of this, even if their `cell_type` mentions
 * cholinergic cells. Keep every use behind {@link hasCholinergicLabels}.
 */
import type { NeuroMorphoNeuron } from "./types.ts";

/** Journal PMID of the only paper with Ch+/Ch- labels. */
const CHOLINERGIC_PMID = "39576005";

/** Name of the label's column in the catalog and plots. */
export const CHOLINERGIC_COLUMN = "Ch+/Ch-";

/**
 * Whether a collection uses the Ch+/Ch- special case.
 * @param pmid - PMID the collection was fetched with, or null for local files.
 */
export function hasCholinergicLabels(pmid: string | null): boolean {
  return pmid === CHOLINERGIC_PMID;
}

/**
 * Read the label from whole `cell_type` entries, spelled as this paper's records spell them.
 * Only meaningful when {@link hasCholinergicLabels} is true for the collection.
 * @returns "Ch+", "Ch-", or null when neither entry is present.
 */
export function cholinergicLabel(neuron: NeuroMorphoNeuron): "Ch+" | "Ch-" | null {
  const types = neuron.cell_type ?? [];
  if (types.includes("Non-cholinergic")) return "Ch-";
  if (types.includes("cholinergic")) return "Ch+";
  return null;
}
