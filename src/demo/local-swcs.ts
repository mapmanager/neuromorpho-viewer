/** Turn SWC files from this computer into a catalog, so they work like the cells of a PMID. */
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";

/** Local files listed as catalog entries, with their text already read. */
export type LocalSwcs = { neurons: NeuroMorphoNeuron[]; texts: Map<number, string> };

/** Folder shown for files opened one at a time, which report no path. */
const NO_FOLDER = "Local file";

/**
 * Read the `.swc` files among those picked, including files in subfolders.
 * IDs count files in path order and only identify them until another collection opens.
 * `archive` holds the containing folder, exactly as named on disk.
 */
export async function readLocalSwcs(files: Iterable<File>): Promise<LocalSwcs> {
  const swcs = Array.from(files)
    .filter(file => file.name.toLowerCase().endsWith(".swc") && !file.name.startsWith("."))
    .map(file => ({ file, path: file.webkitRelativePath || file.name }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const contents = await Promise.all(swcs.map(({ file }) => file.text()));
  return {
    neurons: swcs.map(({ file, path }, index) => ({
      neuron_id: index + 1,
      neuron_name: file.name,
      archive: path.split("/").slice(0, -1).join("/") || NO_FOLDER,
    })),
    texts: new Map(contents.map((text, index) => [index + 1, text])),
  };
}
