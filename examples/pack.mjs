/**
 * Pack a folder made by fetch_neuromorpho.py into the one file the example is built from.
 * Usage: node examples/pack.mjs tmp/nmo_39576005
 */
import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a folder made by fetch_neuromorpho.py.");
const pmid = basename(directory).replace(/^nmo_/, "");
const neurons = JSON.parse(await readFile(join(directory, "metadata.json"), "utf8"));
const texts = await Promise.all(neurons.map(neuron =>
  readFile(join(directory, `${neuron.neuron_name}.CNG.swc`), "utf8")));
const target = new URL(`${pmid}.json.gzip`, import.meta.url);
await writeFile(target, gzipSync(JSON.stringify({ pmid, neurons, texts }), { level: 9 }));
console.log(`${neurons.length} cells → examples/${pmid}.json.gzip`);
