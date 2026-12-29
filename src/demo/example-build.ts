/** Analyze the stored example cells when the site is built. Runs in Node, never in the page. */
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { parameterSchemas } from "../../packages/morphology-analysis/src/index.ts";
import { analyzeCells, catalogCell, type AnalysisSettings } from "./analysis-run.ts";
import type { Example, ExampleCells, ExamplePmid } from "./example.ts";

/** Build the file served at `examplePath(pmid)`, using the settings the Analysis panel starts with. */
export async function buildExample(pmid: ExamplePmid): Promise<Uint8Array> {
  const cells = new URL(`../../examples/${pmid}.json.gzip`, import.meta.url);
  const stored = JSON.parse(gunzipSync(await readFile(cells)).toString("utf8")) as ExampleCells;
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
