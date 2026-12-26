/** Analyze the stored example cells when the site is built. Runs in Node, never in the page. */
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { parameterSchemas } from "../../packages/morphology-analysis/src/index.ts";
import { analyzeCells, catalogCell, type AnalysisSettings } from "./analysis-run.ts";
import type { Example, ExampleCells } from "./example.ts";

const STORED_CELLS = new URL("../../examples/39576005.json.gzip", import.meta.url);

/** Build the file served at `EXAMPLE_PATH`, using the settings the Analysis panel starts with. */
export async function buildExample(): Promise<Uint8Array> {
  const stored = JSON.parse(gunzipSync(await readFile(STORED_CELLS)).toString("utf8")) as ExampleCells;
  const settings: AnalysisSettings = {
    somaZoneUm: parameterSchemas.bifurcation_angles.find(schema => schema.key === "somaZoneUm")!.default as number,
    radialStepUm: parameterSchemas.sholl_crossings.find(schema => schema.key === "radialStepUm")!.default as number,
  };
  const inputs = stored.neurons.map((neuron, index) => catalogCell(neuron, stored.texts[index], stored.pmid));
  const result = await analyzeCells(inputs, settings, () => true);
  const example: Example = { ...stored, run: {
    pmid: stored.pmid, scope: "cohort", label: "Example", created_at: new Date().toISOString(), settings, ...result!,
  } };
  return gzipSync(JSON.stringify(example), { level: 9 });
}
