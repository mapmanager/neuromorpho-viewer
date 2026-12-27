#!/usr/bin/env node
/** Command-line tool: measure a folder of SWC files and write one CSV file per table. Needs Node. */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { parseArgs } from "node:util";
import { analyzeCohort, cohortFiles } from "./index.ts";
import { DEFAULT_SOMA_ZONE_UM } from "./soma.ts";

const USAGE = `Usage: node cli.js FOLDER --out FOLDER [options]

Measure every SWC file in a folder and its subfolders. Writes one CSV file per
table, files.csv describing each file, and settings.json.

Options:
  --out FOLDER       Where to write the results. Earlier results there are replaced.
  --radial-step UM   Spacing of Sholl radii and cable shells. Default 10.
  --soma-zone UM     For files without soma points, forks this close to the root
                     belong to the soma. Default ${DEFAULT_SOMA_ZONE_UM}.
  --help             Show this message.`;

/** SWC files in a folder and its subfolders, as paths relative to it. Hidden files are ignored. */
async function findSwcs(folder: string): Promise<string[]> {
  const paths = await readdir(folder, { recursive: true });
  return paths
    .map(path => path.split(sep).join("/"))
    .filter(path => path.toLowerCase().endsWith(".swc") && !path.split("/").some(part => part.startsWith(".")))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

function positiveSetting(name: string, text: string, zeroAllowed: boolean): number {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value) || value < 0 || (value === 0 && !zeroAllowed)) {
    throw new Error(`--${name} must be a number ${zeroAllowed ? "of 0 or more" : "above 0"}, in µm.`);
  }
  return value;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    out: { type: "string" },
    "radial-step": { type: "string", default: "10" },
    "soma-zone": { type: "string", default: String(DEFAULT_SOMA_ZONE_UM) },
    help: { type: "boolean", default: false },
  } });
  if (values.help) return console.log(USAGE);
  const [folder] = positionals;
  if (positionals.length !== 1 || !values.out) throw new Error(`Give one folder of SWC files, and --out.\n\n${USAGE}`);
  const settings = {
    radialStepUm: positiveSetting("radial-step", values["radial-step"], false),
    somaZoneUm: positiveSetting("soma-zone", values["soma-zone"], true),
  };

  const paths = await findSwcs(folder);
  if (!paths.length) throw new Error(`No SWC files in ${folder}`);
  const inputs = await Promise.all(paths.map(async path =>
    ({ cellId: path, name: path, metadata: path, text: await readFile(join(folder, path), "utf8") })));
  const result = (await analyzeCohort(inputs, settings))!; // Null only when cancelled.

  const { out } = values;
  await mkdir(out, { recursive: true });
  await Promise.all(cohortFiles(result, settings, path => ({ cell_id: path }))
    .map(({ name, text }) => writeFile(join(out, name), text)));
  for (const { metadata, reason } of result.skipped) console.error(`Skipped ${metadata}: ${reason}`);
  console.log(`Measured ${result.cells.length} of ${paths.length} files. Results are in ${values.out}`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
