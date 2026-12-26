/** Download the ready-made example: a paper's cells and their finished analysis. */
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";
import type { AnalysisRun } from "./analysis-run.ts";

/** Address of the example, relative to the site. Not `.gz`, which some servers unpack themselves. */
export const EXAMPLE_PATH = "example/39576005.json.gzip";

/** Cells stored in `examples/`. `texts` holds one SWC file per neuron, in the same order. */
export type ExampleCells = { pmid: string; neurons: NeuroMorphoNeuron[]; texts: string[] };

/** The stored cells with the analysis added when the site is built. */
export type Example = ExampleCells & { run: AnalysisRun };

/**
 * Download and unpack the example.
 * @param siteUrl - Base address of the site, ending in a slash.
 */
export async function fetchExample(siteUrl: string): Promise<Example> {
  const response = await fetch(siteUrl + EXAMPLE_PATH);
  if (!response.ok || !response.body) throw new Error(`The example is unavailable: HTTP ${response.status}`);
  return await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json() as Example;
}
