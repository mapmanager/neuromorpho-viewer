/** Batch behaviour of the single analysis run. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCells, checkCells, type CellInput } from "./analysis-run.ts";

const cell = (neuron_id: number, text: string): CellInput => ({
  metadata: { neuron_id, neuron_name: `n${neuron_id}`, species: "mouse", strain: null, "Ch+/Ch-": null, folder: null }, text,
});
const short = cell(1, "1 6 0 0 0 1 -1\n2 6 15 0 0 1 1");
const long = cell(2, "1 6 0 0 0 1 -1\n2 6 35 0 0 1 1");
const broken = cell(3, "1 6 0 0 0 1 -1\n2 6 5 0 0 1 9");
const settings = { somaZoneUm: 5, radialStepUm: 10 };

test("skips and reports an unreadable file, and shares one radial grid across cells", async () => {
  const run = await analyzeCells([short, broken, long], settings, () => true);
  assert.deepEqual(run!.cells.map(({ metadata }) => metadata.neuron_id), [1, 2]);
  assert.deepEqual(run!.skipped.map(({ metadata }) => metadata.neuron_id), [3]);
  assert.match(run!.skipped[0].reason, /Missing parent/);
  for (const { tables } of run!.cells) {
    assert.deepEqual(tables.sholl_crossings.rows.map(row => row.radius_um), [10, 20, 30, 40]);
    assert.deepEqual(tables.radial_cable_length.rows.map(row => row.outer_radius_um), [10, 20, 30, 40]);
  }
  assert.deepEqual(structuredClone(run), run);
});

test("fails clearly when nothing is readable, and stops when cancelled", async () => {
  await assert.rejects(analyzeCells([broken], settings, () => true), /No readable SWC files/);
  assert.equal(await analyzeCells([short], settings, () => false), null);
  assert.equal(await checkCells([short], () => false), null);
});
