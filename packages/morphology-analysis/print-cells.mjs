/** Print the per-cell table of every SWC in a directory as JSON, whole and by compartment. Used by compare_with_scipy.py. */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { cellMorphology, cohortCompartments, parseSwc } from "./src/index.ts";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a directory of SWC files.");
const rows = [];
for (const file of (await readdir(directory)).filter(name => name.toLowerCase().endsWith(".swc")).sort()) {
  const tree = parseSwc(await readFile(join(directory, file), "utf8"));
  for (const compartmentCodes of cohortCompartments([tree])) {
    rows.push({ ...cellMorphology(tree, file, { compartmentCodes }).rows[0], codes: compartmentCodes });
  }
}
console.log(JSON.stringify(rows));
