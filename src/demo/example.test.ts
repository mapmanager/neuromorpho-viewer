/** The built example holds every stored cell with a finished analysis. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { buildExample } from "./example-build.ts";
import type { Example } from "./example.ts";

test("the example has 136 cells, each with its SWC text and all tables", async () => {
  const { pmid, neurons, texts, run } = JSON.parse(gunzipSync(await buildExample()).toString("utf8")) as Example;
  assert.equal(pmid, "39576005");
  assert.equal(neurons.length, 136);
  assert.equal(texts.length, 136);
  assert.deepEqual(run.skipped, []);
  assert.deepEqual(run.cells.map(cell => cell.metadata.neuron_id), neurons.map(neuron => neuron.neuron_id));
  assert.deepEqual(new Set(run.cells.map(cell => cell.metadata["Ch+/Ch-"])), new Set(["Ch+", "Ch-"]));
  assert.ok(run.cells.every(cell => Object.values(cell.tables).every(table => table.rows.length > 0)));
});
