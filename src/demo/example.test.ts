/** Each built example holds every stored cell with a finished analysis. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { buildExample } from "./example-build.ts";
import { EXAMPLE_PMIDS, exampleFromAddress, fetchExample, type Example, type ExamplePmid } from "./example.ts";

async function built(pmid: ExamplePmid, count: number): Promise<Example> {
  const example = JSON.parse(gunzipSync(await buildExample(pmid)).toString("utf8")) as Example;
  const { neurons, texts, run } = example;
  assert.equal(example.pmid, pmid);
  assert.equal(neurons.length, count);
  assert.equal(texts.length, count);
  assert.deepEqual(run.skipped, []);
  assert.deepEqual(run.cells.map(cell => cell.metadata.neuron_id), neurons.map(neuron => neuron.neuron_id));
  assert.ok(run.cells.every(cell => Object.values(cell.tables).every(table => table.rows.length > 0)));
  return example;
}

test("the first example has 41 cells measured by compartment", async () => {
  const { run } = await built("27706253", 41);
  const compartments = new Set(run.cells.flatMap(cell => cell.tables.cell_morphology.rows.map(row => row.compartment)));
  for (const name of ["Apical", "Axon", "Basal"]) assert.ok(compartments.has(name), name);
});

test("the second example has 136 cells labeled Ch+ or Ch-", async () => {
  const { run } = await built("39576005", 136);
  assert.deepEqual(new Set(run.cells.map(cell => cell.metadata["Ch+/Ch-"])), new Set(["Ch+", "Ch-"]));
});

test("an address names an example by PMID, and 1 is the first", () => {
  assert.equal(exampleFromAddress("1"), EXAMPLE_PMIDS[0]);
  for (const pmid of EXAMPLE_PMIDS) assert.equal(exampleFromAddress(pmid), pmid);
  for (const value of [null, "", "0", "25980955"]) assert.equal(exampleFromAddress(value), null);
});

test("downloading reports progress up to the whole file", async context => {
  const { gzipSync } = await import("node:zlib");
  const file = gzipSync(JSON.stringify({ pmid: "39576005" }));
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return new Response(new Uint8Array(file), { headers: { "content-length": String(file.length) } });
  });
  const shares: number[] = [];
  assert.deepEqual(await fetchExample("/site/", "39576005", share => shares.push(share)), { pmid: "39576005" });
  assert.deepEqual(requests, ["/site/example/39576005.json.gzip"]);
  assert.equal(shares.at(-1), 1);
});
