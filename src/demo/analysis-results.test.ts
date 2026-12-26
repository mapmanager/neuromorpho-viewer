/** Plot settings that depend on the collection. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogColumnsFor, compartmentChoices, EACH_COMPARTMENT, openingFilter } from "./analysis-results.ts";
import type { AnalysisRun } from "./analysis-run.ts";

const run = (pmid: string | null, scope: AnalysisRun["scope"], label: string | null) =>
  ({ pmid, scope, cells: [{ metadata: { "Ch+/Ch-": label } }] }) as unknown as AnalysisRun;

test("cohorts open on Ch+ for PMID 39576005 only", () => {
  assert.deepEqual(openingFilter(run("39576005", "cohort", "Ch+")), { "Ch+/Ch-": "Ch+" });
  assert.deepEqual(openingFilter(run("39576005", "cohort", "Ch-")), {});
  assert.deepEqual(openingFilter(run("39576005", "selected", "Ch+")), {});
  assert.deepEqual(openingFilter(run("25980955", "cohort", "Ch+")), {});
});

test("other collections have no Ch+/Ch- plot column", () => {
  assert.ok(catalogColumnsFor("39576005").includes("Ch+/Ch-"));
  assert.deepEqual(catalogColumnsFor("25980955"),
    ["neuron_id", "neuron_name", "archive", "species", "strain", "brain_region", "cell_type"]);
  assert.deepEqual(catalogColumnsFor(null), ["neuron_id", "neuron_name", "folder"]);
});

test("opens on each compartment, or on dendrites when cells are averaged", () => {
  const measured = (scope: AnalysisRun["scope"], names: (string | undefined)[]) => {
    const rows = names.map(compartment => ({ compartment }));
    return { scope, cells: [{ tables: { cell_morphology: { rows }, sholl_crossings: { rows } } }] } as unknown as AnalysisRun;
  };
  const names = ["All", "Axon", "Basal", "Apical", "Dendrites"];
  const parts = ["Axon", "Basal", "Apical", "Dendrites", "All"];
  const cohort = measured("cohort", names);
  assert.deepEqual(compartmentChoices(cohort, "cell_morphology"), { choices: [EACH_COMPARTMENT, ...parts], opening: EACH_COMPARTMENT });
  assert.deepEqual(compartmentChoices(cohort, "sholl_crossings"), { choices: parts, opening: "Dendrites" });
  assert.equal(compartmentChoices(measured("selected", names), "sholl_crossings").opening, EACH_COMPARTMENT);
  assert.equal(compartmentChoices(measured("cohort", ["All", "Axon", "Basal"]), "sholl_crossings").opening, "Basal");
  // Measured whole, or saved before compartments were measured.
  for (const name of ["All", undefined]) {
    assert.deepEqual(compartmentChoices(measured("cohort", [name]), "cell_morphology"), { choices: [], opening: null });
  }
});
