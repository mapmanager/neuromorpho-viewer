/** Plot settings that depend on the collection. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogColumnsFor, openingFilter } from "./analysis-results.ts";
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
  for (const pmid of ["25980955", null]) {
    assert.deepEqual(catalogColumnsFor(pmid), ["neuron_id", "neuron_name", "species", "strain", "folder"]);
  }
});
