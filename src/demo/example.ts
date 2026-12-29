/** Download a ready-made example: a paper's cells and their finished analysis. */
import type { NeuroMorphoNeuron } from "../neuromorpho/types.ts";
import type { AnalysisRun } from "./analysis-run.ts";

/** Papers with a ready-made example. The first one opens for `?example=1`. */
export const EXAMPLE_PMIDS = ["27706253", "39576005"] as const;
export type ExamplePmid = typeof EXAMPLE_PMIDS[number];

/** Address of an example, relative to the site. Not `.gz`, which some servers unpack themselves. */
export const examplePath = (pmid: ExamplePmid): string => `example/${pmid}.json.gzip`;

/** Example named by the `example` value of a page address, or null without one. */
export function exampleFromAddress(value: string | null): ExamplePmid | null {
  if (value === "1") return EXAMPLE_PMIDS[0];
  return EXAMPLE_PMIDS.find(pmid => pmid === value) ?? null;
}

/** Cells stored in `examples/`. `texts` holds one SWC file per neuron, in the same order. */
export type ExampleCells = { pmid: string; neurons: NeuroMorphoNeuron[]; texts: string[] };

/** The stored cells with the analysis added when the site is built. */
export type Example = ExampleCells & { run: AnalysisRun };

/**
 * Download and unpack an example.
 * @param siteUrl - Base address of the site, ending in a slash.
 * @param onProgress - Receives the downloaded share, from 0 to 1, when the server says how large the file is.
 */
export async function fetchExample(
  siteUrl: string, pmid: ExamplePmid, onProgress: (share: number) => void,
): Promise<Example> {
  const response = await fetch(siteUrl + examplePath(pmid));
  if (!response.ok || !response.body) throw new Error(`This site answered with an error (HTTP ${response.status}).`);
  const size = Number(response.headers.get("content-length"));
  let received = 0;
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      // The server may compress the file once more, so the size is close but not exact.
      if (size) onProgress(Math.min(1, received / size));
      controller.enqueue(chunk);
    },
  }));
  return await new Response(counted.pipeThrough(new DecompressionStream("gzip"))).json() as Example;
}
