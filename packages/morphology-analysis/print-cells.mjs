/** Print the per-cell table of every SWC in a directory as JSON. Used by compare_with_scipy.py. */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { cellMorphology, parseSwc } from "./src/index.ts";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a directory of SWC files.");
const rows = [];
for (const file of (await readdir(directory)).filter(name => name.toLowerCase().endsWith(".swc")).sort()) {
  rows.push(cellMorphology(parseSwc(await readFile(join(directory, file), "utf8")), file).rows[0]);
}
console.log(JSON.stringify(rows));
