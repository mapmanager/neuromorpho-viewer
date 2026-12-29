/** Plot settings that depend on the collection. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cellMorphology, parseSwc } from "../../packages/morphology-analysis/src/index.ts";
import { compartmentChoices, EACH_COMPARTMENT, fourPlots, openingFilter, tablePresets } from "./analysis-results.ts";
import type { AnalysisRun } from "./analysis-run.ts";

const run = (pmid: string | null, scope: AnalysisRun["scope"], label: string | null) =>
  ({ pmid, scope, cells: [{ metadata: { "Ch+/Ch-": label } }] }) as unknown as AnalysisRun;

test("cohorts open on Ch+ for PMID 39576005 only", () => {
  assert.deepEqual(openingFilter(run("39576005", "cohort", "Ch+")), { "Ch+/Ch-": "Ch+" });
  assert.deepEqual(openingFilter(run("39576005", "cohort", "Ch-")), {});
  assert.deepEqual(openingFilter(run("39576005", "selected", "Ch+")), {});
  assert.deepEqual(openingFilter(run("25980955", "cohort", "Ch+")), {});
});

test("opens on each compartment, when there are several", () => {
  const measured = (scope: AnalysisRun["scope"], names: (string | undefined)[]) => {
    const rows = names.map(compartment => ({ compartment }));
    return { scope, cells: [{ tables: { cell_morphology: { rows }, sholl_crossings: { rows } } }] } as unknown as AnalysisRun;
  };
  const names = ["All", "Axon", "Basal", "Apical", "Dendrites"];
  const parts = ["Axon", "Basal", "Apical", "Dendrites", "All"];
  const cohort = measured("cohort", names);
  for (const table of ["cell_morphology", "sholl_crossings"] as const) {
    assert.deepEqual(compartmentChoices(cohort, table), { choices: [EACH_COMPARTMENT, ...parts], opening: EACH_COMPARTMENT });
  }
  assert.equal(compartmentChoices(measured("selected", names), "sholl_crossings").opening, EACH_COMPARTMENT);
  // Measured whole, or saved before compartments were measured.
  for (const name of ["All", undefined]) {
    assert.deepEqual(compartmentChoices(measured("cohort", [name]), "cell_morphology"), { choices: [], opening: null });
  }
});

test("Per cell presets open on Branching and plot columns that exist", () => {
  const presets = tablePresets.cell_morphology;
  assert.equal(presets[0].name, "Branching");
  const columns = cellMorphology(parseSwc("1 1 0 0 0 5 -1"), "cell").columns.map(column => column.name);
  for (const { name, plots } of presets) {
    for (const { xColumn, yColumn } of plots) {
      for (const column of [xColumn, yColumn]) assert.ok(!column || columns.includes(column), `${name} plots ${column}`);
    }
  }
});

test("every preset describes all four plots, repeating its first one", () => {
  for (const { plots } of Object.values(tablePresets).flat()) {
    const all = fourPlots(plots);
    assert.equal(all.length, 4);
    assert.deepEqual(all.slice(0, plots.length), plots);
    for (const plot of all.slice(plots.length)) assert.deepEqual(plot, plots[0]);
  }
});
