/** Keep the user docs in step with the columns the analysis produces. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { analyzeCells } from "./analysis-run.ts";
import type { TableId } from "../../packages/morphology-analysis/src/index.ts";

const headings: Record<TableId, string> = {
  cell_morphology: "Per cell", sholl_crossings: "Sholl", radial_cable_length: "Radial cable",
  terminal_path_lengths: "Tips", bifurcation_angles: "Angles",
};

test("docs/analysis-tables.md lists every analysis column, and no others", async () => {
  const page = readFileSync(new URL("../../docs/analysis-tables.md", import.meta.url), "utf8");
  const metadata = { neuron_id: 1, neuron_name: "n", archive: null, species: null, strain: null, brain_region: null, cell_type: null, "Ch+/Ch-": null, folder: null };
  const run = await analyzeCells([{ metadata, text: "1 1 0 0 0 5 -1\n2 3 9 0 0 1 1" }],
    { somaZoneUm: 5, radialStepUm: 10 }, () => true);
  for (const [id, heading] of Object.entries(headings) as [TableId, string][]) {
    const section = page.split(/^## /m).find(part => part.startsWith(`${heading}\n`)) ?? "";
    const documented = [...section.matchAll(/^\| [^|]+ \| `(\w+)` \|/gm)].map(match => match[1]);
    const columns = run!.cells[0].tables[id].columns
      .filter(column => column.category !== "Identity").map(column => column.name);
    assert.deepEqual(documented.sort(), columns.sort(), heading);
  }
});
