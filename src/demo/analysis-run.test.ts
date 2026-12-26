/** Batch behaviour of the single analysis run. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCells, catalogCell, checkCells, type CellInput } from "./analysis-run.ts";

const cell = (neuron_id: number, text: string): CellInput => ({
  metadata: { neuron_id, neuron_name: `n${neuron_id}`, archive: null, species: "mouse", strain: null, brain_region: null, cell_type: null, "Ch+/Ch-": null, folder: null }, text,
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

test("measures compartments when a collection has several, and skips those a cell lacks", async () => {
  const typed = (id: number, types: number[]) => cell(id, ["1 1 0 0 0 5 -1",
    ...types.map((type, index) => `${index + 2} ${type} ${10 * (index + 1)} 0 0 1 1\n${index + 12} ${type} ${10 * (index + 1)} 30 0 1 ${index + 2}`),
  ].join("\n"));
  const names = async (inputs: CellInput[]) => (await analyzeCells(inputs, settings, () => true))!.cells
    .map(({ tables }) => tables.cell_morphology.rows.map(row => row.compartment));
  assert.deepEqual(await names([typed(1, [2, 3, 4]), typed(2, [3])]), [
    ["All", "Axon", "Basal", "Apical", "Dendrites"], ["All", "Basal", "Dendrites"],
  ]);
  assert.deepEqual(await names([typed(1, [3]), typed(2, [3])]), [["All"], ["All"]]);
  const run = await analyzeCells([typed(1, [2, 3, 4])], settings, () => true);
  for (const table of Object.values(run!.cells[0].tables)) {
    assert.equal(new Set(table.rows.map(row => row.row_id)).size, table.rows.length);
  }
});

test("carries the catalog's description of a cell", () => {
  const neuron = {
    neuron_id: 7, neuron_name: "n7", archive: "Rancz", species: "mouse", strain: " ",
    brain_region: ["neocortex", "occipital"], cell_type: [],
  };
  const { metadata } = catalogCell(neuron, "", "32463356");
  assert.deepEqual(metadata, {
    neuron_id: 7, neuron_name: "n7", archive: "Rancz", species: "mouse", strain: null,
    brain_region: "neocortex, occipital", cell_type: null, folder: null, "Ch+/Ch-": null,
  });
  const local = catalogCell(neuron, "", null).metadata;
  assert.deepEqual([local.archive, local.folder], [null, "Rancz"]);
});
