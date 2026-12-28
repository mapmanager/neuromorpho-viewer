/** Keep the user docs in step with the files people download. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { strFromU8, unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { exportZip } from "./analysis-export.ts";
import { analyzeCells, catalogCell } from "./analysis-run.ts";

const page = readFileSync(new URL("../../docs/analysis-tables.md", import.meta.url), "utf8");

/** Columns listed in the tables below one heading, up to the next heading of the same or a higher level. */
function documentedColumns(heading: string, level: "##" | "###"): string[] {
  const end = level === "##" ? /^## /m : /^##+ /m;
  const section = page.split(`\n${level} ${heading}\n`)[1]?.split(end)[0];
  assert.ok(section, `docs/analysis-tables.md has no "${heading}" section`);
  return [...section.matchAll(/^\| [^|]+ \| `([^`]+)` \|/gm)].map(match => match[1]);
}

const ownColumns: Record<string, string[]> = {
  "cell_morphology.csv": documentedColumns("Per cell", "##"),
  "sholl_crossings.csv": documentedColumns("Sholl", "##"),
  "radial_cable_length.csv": documentedColumns("Radial cable", "##"),
  "terminal_path_lengths.csv": documentedColumns("Tips", "##"),
  "bifurcation_angles.csv": documentedColumns("Angles", "##"),
  "files.csv": documentedColumns("files.csv", "###"),
};
const cellColumns = documentedColumns("Columns that describe the cell", "###");

/** Header of every CSV file in the zip that a collection produces, and the names of all its files. */
async function downloaded(pmid: string | null): Promise<{ names: string[]; headers: Map<string, string[]> }> {
  const neuron = { neuron_id: 1, neuron_name: "n", archive: "a", species: null, strain: null, brain_region: null, cell_type: null };
  const settings = { somaZoneUm: 5, radialStepUm: 10 };
  const result = await analyzeCells([catalogCell(neuron, "1 1 0 0 0 5 -1\n2 3 9 0 0 1 1", pmid)], settings, () => true);
  const zip = unzipSync(await exportZip({ pmid, scope: "cohort", label: "Full cohort", created_at: "2026-12-28T00:00:00Z", settings, ...result! }));
  const files = Object.entries(zip).map(([path, bytes]) => [path.split("/")[1], strFromU8(bytes)]);
  return {
    names: files.map(([name]) => name),
    headers: new Map(files.filter(([name]) => name.endsWith(".csv")).map(([name, text]) => [name, text.split("\n")[0].split(",")])),
  };
}

test("docs/analysis-tables.md lists every downloaded file and column, and no others", async () => {
  const collections = await Promise.all(["39576005", "1", null].map(downloaded));
  const describesCell = new Set<string>();
  for (const { names, headers } of collections) {
    for (const name of names) assert.ok(page.includes(`\n| \`${name}\` |`), `${name} is not in the docs`);
    assert.deepEqual([...headers.keys()].sort(), Object.keys(ownColumns).sort());
    for (const [name, header] of headers) {
      const shared = header.filter(column => cellColumns.includes(column));
      shared.forEach(column => describesCell.add(column));
      assert.deepEqual(header.filter(column => !shared.includes(column)).sort(), [...ownColumns[name]].sort(), name);
    }
  }
  assert.deepEqual([...describesCell].sort(), [...cellColumns].sort());
});
