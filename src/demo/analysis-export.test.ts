/** Downloaded and copied results. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { exportName, exportTable, exportZip } from "./analysis-export.ts";
import { analyzeCells, catalogCell, type AnalysisRun } from "./analysis-run.ts";

const neuron = (neuron_id: number, neuron_name: string) =>
  ({ neuron_id, neuron_name, archive: "Rancz", species: "mouse", strain: "C57BL/6, \"J\"", brain_region: ["neocortex", "occipital"], cell_type: [] });
const swc = "1 1 0 0 2 5 -1\n2 3 9 0 2 1 1\n3 3 30 9 2 1 2\n4 3 30 -9 2 1 2";

async function makeRun(pmid: string | null): Promise<AnalysisRun> {
  const settings = { somaZoneUm: 5, radialStepUm: 20 };
  const result = await analyzeCells(
    [catalogCell(neuron(7, "n7"), swc, pmid), catalogCell(neuron(8, "n8"), "1 3 0 0 0 1 -1\n2 3 5 0 0 1 9", pmid)], settings, () => true);
  return { pmid, scope: "cohort", label: "Full cohort", created_at: "2026-12-26T00:00:00Z", settings, ...result! };
}

test("copies a table with the neuron table's columns, and without row IDs", async () => {
  const run = await makeRun("32463356");
  const [header, first, ...rest] = exportTable(run, "sholl_crossings", "\t").trimEnd().split("\n").map(line => line.split("\t"));
  assert.deepEqual(header, ["cell_id", "compartment", "radius_um", "crossing_count",
    "neuron_id", "neuron_name", "archive", "species", "strain", "brain_region", "cell_type"]);
  assert.deepEqual(first, ["7", "All", "20", "2", "7", "n7", "Rancz", "mouse", '"C57BL/6, ""J"""', "neocortex, occipital", ""]);
  assert.equal(rest.length, 1);
});

test("zips every table, the list of files and the settings", async () => {
  const files = unzipSync(await exportZip(await makeRun(null)));
  assert.deepEqual(Object.keys(files).map(path => path.split("/")), [
    "cell_morphology.csv", "sholl_crossings.csv", "radial_cable_length.csv", "terminal_path_lengths.csv",
    "bifurcation_angles.csv", "files.csv", "settings.json",
  ].map(name => ["local-files_full-cohort", name]));
  const listed = strFromU8(files["local-files_full-cohort/files.csv"]).trimEnd().split("\n");
  assert.match(listed[0], /^cell_id,status,.*,neuron_name,folder$/);
  assert.match(listed[1], /^7,measured,one_point,0,0,2,.*,n7,Rancz$/);
  assert.match(listed[2], /^8,skipped,,,,,.*Missing parent.*,n8,Rancz$/);
  assert.equal(JSON.parse(strFromU8(files["local-files_full-cohort/settings.json"])).settings.radialStepUm, 20);
});

test("names files after the paper and cell", () => {
  assert.equal(exportName({ pmid: "1", label: "a/b: c.CNG.swc" }), "pmid-1_a-b-c");
});
