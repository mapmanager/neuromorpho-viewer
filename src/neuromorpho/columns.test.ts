/** The neuron table and the plots describe a cell with the same columns. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogColumnsFor, neuronTableColumns } from "./columns.ts";

test("each kind of collection has its own columns, and only PMID 39576005 has Ch+/Ch-", () => {
  assert.deepEqual(catalogColumnsFor("39576005"),
    ["neuron_id", "neuron_name", "archive", "species", "strain", "Ch+/Ch-", "brain_region", "cell_type"]);
  assert.deepEqual(catalogColumnsFor("25980955"),
    ["neuron_id", "neuron_name", "archive", "species", "strain", "brain_region", "cell_type"]);
  assert.deepEqual(catalogColumnsFor(null), ["neuron_id", "neuron_name", "folder"]);
});

test("the neuron table has readable headings, with Folder for local files", () => {
  const labels = (pmid: string | null) => neuronTableColumns(pmid).map(({ label }) => label);
  assert.deepEqual(labels("39576005"),
    ["NMO", "Neuron ID", "Neuron name", "Archive", "Species", "Strain", "Ch+/Ch-", "Brain region", "Cell type"]);
  assert.deepEqual(labels(null),
    ["NMO", "Neuron ID", "Neuron name", "Folder", "Species", "Strain", "Brain region", "Cell type"]);
});

test("cells show their values, and a dash where there is none", () => {
  const neuron = { neuron_id: 7, neuron_name: "n7", archive: "control", species: "mouse", strain: null,
    brain_region: ["neocortex", "occipital"], cell_type: [] };
  const shown = neuronTableColumns(null).filter(({ key }) => key !== "nmo").map(({ value }) => value(neuron));
  assert.deepEqual(shown, ["7", "n7", "control", "mouse", "—", "neocortex, occipital", "—"]);
});
