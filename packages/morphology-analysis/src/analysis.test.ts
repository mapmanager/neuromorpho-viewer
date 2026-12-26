/** Hand-calculated geometry and public table contract tests. */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bifurcationAngles, parseSwc, radialCableLength, resolveShollRadii, shollCrossings, terminalPathLengths,
  parameterSchemas, type AnalysisTable,
} from "./index.ts";

const chord = parseSwc("1 6 -2 0 0 1 -1\n2 6 2 0 0 1 1");
const fork = parseSwc([
  "1 6 0 0 0 1 -1", "2 6 1 0 0 1 1", "3 6 0 1 0 1 1", "4 6 1 1 0 1 2",
].join("\n"));

test("defaults both radial grids to 10 µm steps beyond the selected cable extent", () => {
  const tree = parseSwc("1 6 0 0 0 1 -1\n2 6 20 0 0 1 1\n3 2 80 0 0 1 1");
  const options = { compartmentCode: 6 };
  const sholl = shollCrossings(tree, "grid", options);
  assert.deepEqual(sholl.parameters.radiiUm, [10, 20, 30]);
  assert.deepEqual(sholl.rows.map(row => row.crossing_count), [1, 0, 0]);
  const shell = radialCableLength(tree, "grid", options);
  assert.deepEqual(shell.parameters.shellEdgesUm, [0, 10, 20, 30]);
  shell.rows.forEach((row, index) => {
    assert.ok(Math.abs(Number(row.cable_length_um) - [10, 10, 0][index]) < 1e-12);
  });
});

test("one cohort grid keeps a zero row for a shorter tracing at the same radius", () => {
  const short = parseSwc("1 6 0 0 0 1 -1\n2 6 15 0 0 1 1");
  const long = parseSwc("1 6 0 0 0 1 -1\n2 6 35 0 0 1 1");
  const radiiUm = resolveShollRadii([short, long]);
  assert.deepEqual(radiiUm, [10, 20, 30, 40]);
  const tables = [short, long].map((tree, index) => shollCrossings(tree, String(index), { radiiUm }));
  assert.deepEqual(tables.map(table => table.rows.map(row => row.crossing_count)), [[1, 0, 0, 0], [1, 1, 1, 0]]);
  assert.deepEqual(resolveShollRadii([short, long], { radiiUm: [11, 45] }), [11, 45]);
});

function checkContract(result: AnalysisTable) {
  const names = result.columns.map(column => column.name);
  assert.equal(new Set(names).size, names.length);
  const ids = new Set();
  for (const row of result.rows) {
    assert.deepEqual(Object.keys(row), names);
    ids.add(row.row_id);
    for (const column of result.columns) {
      const value = row[column.name];
      if (value === null) assert.ok(column.nullable);
      else assert.equal(typeof value, column.type);
      if (typeof value === "number") assert.ok(Number.isFinite(value));
    }
  }
  assert.equal(ids.size, result.rows.length);
  for (const parameter of parameterSchemas[result.table_id]) {
    assert.ok(Object.hasOwn(result.parameters, parameter.key));
  }
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(result))), JSON.stringify(result));
}

test("counts double crossings, omits a tangent and a terminal-only contact", () => {
  const options = { centerUm: [0, 0, 0] as const, radiiUm: [1, 2, 3] };
  const table = shollCrossings(chord, "chord", options);
  assert.deepEqual(table.rows.map(row => row.crossing_count), [2, 0, 0]);
  options.radiiUm[0] = 0.5;
  assert.deepEqual(table.parameters.radiiUm, [1, 2, 3]);
  assert.equal(shollCrossings(chord, "tangent", { centerUm: [0, 1, 0], radiiUm: [1] }).rows[0].crossing_count, 0);
  checkContract(table);
});

test("counts a shared boundary node once and an outside-to-outside touch zero times", () => {
  const shared = parseSwc("1 6 0 0 0 1 -1\n2 6 1 0 0 1 1\n3 6 2 0 0 1 2\n4 6 1 1 0 1 2");
  assert.equal(shollCrossings(shared, "shared", { radiiUm: [1] }).rows[0].crossing_count, 1);
  const touch = parseSwc("1 6 2 -1 0 1 -1\n2 6 1 0 0 1 1\n3 6 2 1 0 1 2");
  assert.equal(shollCrossings(touch, "touch", { centerUm: [0, 0, 0], radiiUm: [1] }).rows[0].crossing_count, 0);
});

test("clips shell lengths, including both pieces of a chord", () => {
  const result = radialCableLength(chord, "chord", { centerUm: [0, 0, 0], shellEdgesUm: [0, 1, 2, 4] });
  assert.deepEqual(result.rows.map(row => row.cable_length_um), [2, 2, 0]);
  checkContract(result);
});

test("measures true terminal paths across type changes, excluding a soma attachment", () => {
  const morphology = parseSwc("1 1 0 0 0 1 -1\n2 3 5 0 0 1 1\n3 3 8 0 0 1 2\n4 4 8 4 0 1 3");
  const result = terminalPathLengths(morphology, "typed", { compartmentCode: 4 });
  assert.deepEqual(result.rows.map(row => [row.tip_node_id, row.path_length_um]), [[4, 7]]);
  assert.deepEqual(terminalPathLengths(morphology, "typed", { compartmentCode: 3 }).rows, []);
  assert.deepEqual(terminalPathLengths(fork, "rooted").rows.map(row => row.path_length_um), [1, 2]);
  checkContract(result);
});

test("distinguishes local and remote angles and supports root-fork filtering", () => {
  const result = bifurcationAngles(fork, "fork");
  assert.equal(result.rows[0].local_angle_rad, Math.PI / 2);
  assert.equal(result.rows[0].remote_angle_rad, Math.PI / 4);
  assert.equal(result.rows[0].is_root_fork, true);
  assert.deepEqual(bifurcationAngles(fork, "fork", { includeRootFork: false }).rows, []);
  checkContract(result);
});

test("stops remote angle vectors at type changes and reports undefined vectors", () => {
  const changed = parseSwc("1 6 0 0 0 1 -1\n2 3 1 0 0 1 1\n3 4 0 1 0 1 1\n4 4 1 1 0 1 2");
  assert.equal(bifurcationAngles(changed, "typed").rows[0].remote_angle_rad, Math.PI / 2);
  const degenerate = parseSwc("1 6 0 0 0 1 -1\n2 6 0 0 0 1 1\n3 6 0 1 0 1 1");
  const result = bifurcationAngles(degenerate, "degenerate");
  assert.equal(result.rows[0].local_angle_rad, null);
  assert.equal(result.rows[0].remote_angle_rad, null);
  assert.deepEqual(result.diagnostics.map(issue => issue.code), ["undefined_local_angle", "undefined_remote_angle"]);
  checkContract(result);
});

test("rejects malformed trees and invalid parameter settings", () => {
  assert.throws(() => parseSwc("1 6 0 0 0 1 -1\n2 6 0 0 0 1 3\n3 6 0 0 0 1 2"), /cycle/);
  assert.throws(() => parseSwc("1 6 0 0 0 1 -1\n1 6 0 0 0 1 1"), /Duplicate/);
  assert.throws(() => parseSwc("1 6 0 0 0 1 -1\n2 6 0 0 0 1 3"), /Missing parent/);
  assert.throws(() => shollCrossings(chord, "bad", { radiiUm: [2, 1] }), /radiiUm/);
  assert.throws(() => radialCableLength(chord, "bad", { shellEdgesUm: [0] }), /shellEdgesUm/);
});
