/** Hand-calculated geometry and public table contract tests. */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bifurcationAngles, cellMorphology, checkSwc, cohortCompartments, compartmentName, parseSwc, radialCableLength, resolveRadialGrid, shollCrossings, terminalPathLengths,
  parameterSchemas, type AnalysisTable,
} from "./index.ts";
import { radialSegment } from "./geometry.ts";
import { rootAngles } from "./root-angles.ts";

const chord = parseSwc("1 6 -2 0 0 1 -1\n2 6 2 0 0 1 1");
const fork = parseSwc([
  "1 6 0 0 0 1 -1", "2 6 1 0 0 1 1", "3 6 0 1 0 1 1", "4 6 1 1 0 1 2",
].join("\n"));

test("defaults both radial grids to 10 µm steps beyond the selected cable extent", () => {
  const tree = parseSwc("1 6 0 0 0 1 -1\n2 6 20 0 0 1 1\n3 2 80 0 0 1 1");
  const options = { compartmentCodes: [6] };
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
  const radiiUm = resolveRadialGrid([short, long]);
  assert.deepEqual(radiiUm, [10, 20, 30, 40]);
  const tables = [short, long].map((tree, index) => shollCrossings(tree, String(index), { radiiUm }));
  assert.deepEqual(tables.map(table => table.rows.map(row => row.crossing_count)), [[1, 0, 0, 0], [1, 1, 1, 0]]);
  assert.deepEqual(resolveRadialGrid([short, long], { radialStepUm: 20 }), [20, 40]);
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
  const result = terminalPathLengths(morphology, "typed", { compartmentCodes: [4] });
  assert.deepEqual(result.rows.map(row => [row.tip_node_id, row.path_length_um]), [[4, 7]]);
  assert.deepEqual(terminalPathLengths(morphology, "typed", { compartmentCodes: [3] }).rows, []);
  assert.deepEqual(terminalPathLengths(fork, "rooted").rows.map(row => row.path_length_um), [1, 2]);
  assert.deepEqual(result.rows.map(row => row.compartment), ["Apical"]);
  checkContract(result);
});

test("measures each compartment as if the others were absent", () => {
  // Basal: 2 → 3, which forks into 4 and 5. The axon 6 leaves basal point 2 and forks into 7 and 8. Apical: 9.
  const tree = parseSwc([
    "1 1 0 0 0 5 -1", "2 3 10 0 0 1 1", "3 3 20 0 0 1 2", "4 3 30 0 0 1 3", "5 3 20 10 0 1 3",
    "6 2 10 -10 0 1 2", "7 2 10 -20 0 1 6", "8 2 10 -10 9 1 6", "9 4 0 50 0 1 1", "10 4 0 90 0 1 9",
  ].join("\n"));
  const compartments = cohortCompartments([tree]);
  assert.deepEqual(compartments.map(compartmentName), ["All", "Axon", "Basal", "Apical", "Dendrites"]);
  const rows = compartments.map(compartmentCodes => cellMorphology(tree, "parts", { compartmentCodes }).rows[0]);
  const values = (column: string) => rows.map(row => row[column]);
  // The axon is one primary process with its own orders. Its start is a fork only in the whole cell.
  assert.deepEqual(values("primary_process_count"), [2, 1, 1, 1, 2]);
  assert.deepEqual(values("branch_point_count"), [3, 1, 1, 0, 1]);
  assert.deepEqual(values("first_order_process_count"), [2, 2, 2, 0, 2]);
  assert.deepEqual(values("tip_count"), [5, 2, 2, 1, 3]);
  assert.deepEqual(values("cable_length_um"), [99, 29, 30, 40, 70]);
  assert.deepEqual(values("extent_x_um"), [30, 10, 30, 0, 30]);
  // Every radius is 1, so area is 2π times length and adds up like it.
  values("process_area_um2").forEach((area, index) => close(area, 2 * Math.PI * [99, 29, 30, 40, 70][index]));
  assert.deepEqual(values("cable_length_per_primary_um"), [49.5, 29, 30, 40, 35]);
  // Point 2 is a fork at the very start of its process, which leaves no branch before it.
  assert.deepEqual(values("mean_branch_length_um"), [99 / 7, 29 / 3, 10, 40, 70 / 4]);
  assert.deepEqual(values("max_branch_order"), [2, 1, 1, 0, 1]);
  assert.deepEqual(values("partition_asymmetry"), [0, 0, 0, null, 0]);
  const count = (table: AnalysisTable) => table.rows.length;
  assert.deepEqual(compartments.map(compartmentCodes => count(bifurcationAngles(tree, "parts", { compartmentCodes }))), [3, 1, 1, 0, 1]);
  assert.deepEqual(compartments.map(compartmentCodes => count(terminalPathLengths(tree, "parts", { compartmentCodes }))), [5, 2, 2, 1, 3]);
  const crossings = compartments.map(compartmentCodes =>
    shollCrossings(tree, "parts", { radiiUm: [15, 25, 60], compartmentCodes }).rows.map(row => Number(row.crossing_count)));
  assert.deepEqual(crossings[0], crossings[1].map((value, index) => value + crossings[4][index]));
  assert.deepEqual(crossings[4], crossings[2].map((value, index) => value + crossings[3][index]));
  checkContract(cellMorphology(tree, "parts", { compartmentCodes: [2] }));
  assert.throws(() => cellMorphology(tree, "bad", { compartmentCodes: [4, 3] }), /compartmentCodes/);
  assert.throws(() => cellMorphology(tree, "bad", { compartmentCodes: [2.5] }), /compartmentCodes/);
});

test("a cohort with one neurite type is only measured whole", () => {
  assert.deepEqual(cohortCompartments([chord, fork]), [null]);
  assert.deepEqual(cohortCompartments([chord, parseSwc("1 1 0 0 0 1 -1\n2 2 9 0 0 1 1")]), [null, [2], [6]]);
});

test("distinguishes local and remote angles and skips forks inside the soma zone", () => {
  const result = bifurcationAngles(fork, "fork", { somaZoneUm: 0 });
  assert.equal(result.rows[0].local_angle_rad, Math.PI / 2);
  assert.equal(result.rows[0].remote_angle_rad, Math.PI / 4);
  assert.equal(result.rows[0].is_root_fork, true);
  assert.deepEqual(bifurcationAngles(fork, "fork").rows, []);
  checkContract(result);
});

test("stops remote angle vectors at type changes and reports undefined vectors", () => {
  const changed = parseSwc("1 6 0 0 0 1 -1\n2 3 1 0 0 1 1\n3 4 0 1 0 1 1\n4 4 1 1 0 1 2");
  assert.equal(bifurcationAngles(changed, "typed", { somaZoneUm: 0 }).rows[0].remote_angle_rad, Math.PI / 2);
  const degenerate = parseSwc("1 6 0 0 0 1 -1\n2 6 0 0 0 1 1\n3 6 0 1 0 1 1");
  const result = bifurcationAngles(degenerate, "degenerate", { somaZoneUm: 0 });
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
  assert.throws(() => shollCrossings(chord, "bad", { radialStepUm: 0 }), /radialStepUm/);
  assert.throws(() => bifurcationAngles(fork, "bad", { somaZoneUm: -1 }), /somaZoneUm/);
});

// One neurite from (10, 0, 0) to (30, 0, 0), attached to each way of writing a 5 µm soma.
const neurite = (id: number, parent: number) => `${id} 3 10 0 0 1 ${parent}\n${id + 1} 3 30 0 0 1 ${id}`;
const somaEncodings = {
  one_point: `1 1 0 0 0 5 -1\n${neurite(2, 1)}`,
  three_point: `1 1 0 0 0 5 -1\n2 1 0 5 0 5 1\n3 1 0 -5 0 5 1\n${neurite(4, 1)}`,
  multi_point: `1 1 -4 0 0 5 -1\n2 1 0 0 0 5 1\n3 1 4 0 0 5 2\n${neurite(4, 3)}`,
};

test("gives the same measurements however the soma is written, without its connecting line", () => {
  for (const [kind, text] of Object.entries(somaEncodings)) {
    const tree = parseSwc(text);
    assert.equal(checkSwc(tree).somaKind, kind);
    assert.equal(checkSwc(tree).cableLengthUm, 20);
    const sholl = shollCrossings(tree, kind, { radiiUm: [5, 15, 25, 35] });
    assert.deepEqual(sholl.rows.map(row => row.crossing_count), [0, 1, 1, 0]);
    assert.deepEqual(sholl.parameters.centerUm, [0, 0, 0]);
    assert.equal(sholl.parameters.centerSource, "soma_mean");
    const shell = radialCableLength(tree, kind, { shellEdgesUm: [0, 10, 20, 40] });
    const [cell] = cellMorphology(tree, kind).rows;
    assert.deepEqual([cell.primary_process_count, cell.cable_length_um, cell.max_diameter_um], [1, 20, 30]);
    assert.deepEqual(shell.rows.map(row => Math.round(Number(row.cable_length_um) * 1e9) / 1e9), [0, 10, 10]);
  }
});

test("a type-1 soma overrides the soma zone, and root edges stay when there is none", () => {
  const nearFork = "2 3 1 0 0 1 1\n3 3 20 0 0 1 2\n4 3 0 20 0 1 2";
  const typed = parseSwc(`1 1 0 0 0 1 -1\n${nearFork}`);
  assert.equal(bifurcationAngles(typed, "typed").rows.length, 1);
  const untyped = parseSwc(`1 6 0 0 0 1 -1\n${nearFork}`);
  assert.equal(bifurcationAngles(untyped, "untyped").rows.length, 0);
  assert.equal(checkSwc(untyped).somaKind, "none");
  assert.equal(checkSwc(untyped).cableLengthUm - checkSwc(typed).cableLengthUm, 1);
});

test("counts processes by order outward from the soma", () => {
  // Two processes leave the soma. One forks into 3 and 4, then 4 forks into 5, 6 and 7.
  const tree = parseSwc([
    "1 1 0 0 0 1 -1", "2 3 10 0 0 1 1", "3 3 20 5 0 1 2", "4 3 20 -5 0 1 2",
    "5 3 30 0 0 1 4", "6 3 30 -5 0 1 4", "7 3 30 -9 9 1 4", "8 3 -10 0 0 1 1",
  ].join("\n"));
  const result = cellMorphology(tree, "orders");
  const [row] = result.rows;
  assert.deepEqual([row.primary_process_count, row.first_order_process_count, row.second_order_process_count], [2, 2, 3]);
  assert.deepEqual([row.branch_point_count, row.branch_points_per_primary, row.tip_count], [2, 1, 5]);
  checkContract(result);
});

test("treats samples near the root as soma only while they stay connected inside the zone", () => {
  // The first fork is inside 5 µm. One branch leaves the zone, returns and forks again.
  const tree = parseSwc([
    "1 6 0 0 0 1 -1", "2 6 3 0 0 1 1", "3 6 9 0 0 1 2", "4 6 0 9 0 1 2",
    "5 6 4 1 0 1 3", "6 6 20 0 1 1 5", "7 6 0 -20 0 1 5",
  ].join("\n"));
  const values = (somaZoneUm: number) => {
    const [row] = cellMorphology(tree, "zone", { somaZoneUm }).rows;
    return [row.primary_process_count, row.branch_point_count, row.soma_zone_fork_count];
  };
  assert.deepEqual(values(5), [2, 1, 1]);
  assert.deepEqual(values(0), [1, 2, 0]);
});

test("measures the hull of a known box and leaves 3D values empty for a flat tracing", () => {
  // Corners of a 10 × 20 × 30 box, traced as one path from the root.
  const corners = [0, 10].flatMap(x => [0, 20].flatMap(y => [0, 30].map(z => [x, y, z])));
  const box = parseSwc(corners.map((point, index) => `${index + 1} 3 ${point.join(" ")} 1 ${index || -1}`).join("\n"));
  const [row] = cellMorphology(box, "box").rows;
  const near = (actual: unknown, expected: number) =>
    assert.ok(Math.abs(Number(actual) - expected) < 1e-9 * expected, `${actual} is not ${expected}`);
  near(row.hull_volume_um3, 6000);
  near(row.hull_area_um2, 2200);
  near(row.hull_sphericity, Math.cbrt(Math.PI) * 36000 ** (2 / 3) / 2200);
  near(row.projected_area_um2, 200);
  near(row.max_diameter_um, Math.hypot(10, 20, 30));
  near(row.centroid_distance_um, Math.hypot(5, 10, 15));
  assert.deepEqual([row.extent_x_um, row.extent_y_um, row.extent_z_um], [10, 20, 30]);

  const flat = cellMorphology(parseSwc("1 6 0 0 0 1 -1\n2 6 10 0 0 1 1\n3 6 0 10 0 1 1\n4 6 10 10 0 1 2\n5 6 3 4 0 1 1"), "flat");
  assert.equal(flat.rows[0].hull_volume_um3, null);
  assert.equal(flat.rows[0].hull_sphericity, null);
  near(flat.rows[0].projected_area_um2, 100);
  checkContract(flat);
  const line = cellMorphology(parseSwc("1 6 0 0 0 1 -1\n2 6 10 0 0 1 1\n3 6 20 0 0 1 2\n4 6 30 0 0 1 3\n5 6 40 0 0 1 4"), "line");
  assert.deepEqual([line.rows[0].hull_volume_um3, line.rows[0].projected_area_um2, line.rows[0].max_diameter_um], [null, 0, 40]);
  const somaOnly = cellMorphology(parseSwc("1 1 0 0 0 5 -1"), "soma only").rows[0];
  assert.deepEqual([somaOnly.primary_process_count, somaOnly.branch_points_per_primary, somaOnly.cable_length_um], [0, null, 0]);
});

test("the SWC check reports unusual files without changing them", () => {
  const codes = (text: string) => checkSwc(parseSwc(text)).warnings.map(warning => warning.code);
  assert.deepEqual(codes("1 1 0 0 0 1 -1\n2 3 2 0 0 1 1\n3 3 9 0 5 1 2"), []);
  assert.deepEqual(codes("1 1 0 0 0 1 -1\n2 3 4 0 0 1 1\n3 3 9 0 5 1 2"), ["distant_process"]);
  assert.deepEqual(codes("1 1 0 0 0 1 -1\n2 3 2 0 0 1 1\n3 1 3 0 5 1 2"), ["separate_somas"]);
  assert.deepEqual(codes("1 3 0 0 0 1 -1\n2 1 2 0 0 1 1\n3 3 4 0 1 1 2"), ["root_outside_soma"]);
  assert.deepEqual(codes("1 6 0 0 0 0 -1\n2 6 0 0 0 1 1\n3 6 3 0 0 1 2"), ["flat", "zero_length_segments", "zero_radii"]);
  assert.deepEqual(codes("1 1 0 0 0 1 -1"), ["no_neurites"]);
});

/** One per-cell row for branches attached to a soma point at the origin. */
const attached = (...points: string[]) =>
  cellMorphology(parseSwc(["1 1 0 0 0 5 -1", ...points].join("\n")), "attached").rows[0];
const close = (actual: unknown, expected: number, tolerance = 1e-9) =>
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

test("sums process area over tapered tubes, and cable length per primary process", () => {
  // A cone from radius 4 to 1 with a slant of 5, then a cylinder. The line from the soma is not included.
  const cell = attached("2 3 10 0 0 4 1", "3 3 14 0 0 1 2", "4 3 20 0 0 1 3", "5 3 -10 0 0 1 1", "6 3 -20 0 0 1 5");
  close(cell.process_area_um2, Math.PI * (5 * 5 + 2 * 6 + 2 * 10));
  assert.equal(cell.cable_length_per_primary_um, 10);
  assert.equal(attached("2 3 10 0 0 0 1", "3 3 20 0 0 0 2").process_area_um2, null);
  close(attached("2 3 10 0 0 0 1", "3 3 20 0 0 1 2").process_area_um2, Math.PI * Math.hypot(10, 1));
  const empty = attached();
  assert.deepEqual([empty.process_area_um2, empty.cable_length_per_primary_um, empty.mean_root_angle_rad, empty.centripetal_bias],
    [0, null, null, null]);
});

test("measures root angles exactly, whatever the spacing of the points", () => {
  close(attached("2 3 10 0 0 1 1", "3 3 20 0 0 1 2").mean_root_angle_rad, 0);
  // Toward the soma, as after a hairpin turn.
  const inward = attached("2 3 20 0 0 1 1", "3 3 10 0 0 1 2");
  close(inward.mean_root_angle_rad, Math.PI);
  assert.ok(Number(inward.centripetal_bias) < 0);
  // Past the soma, 10 µm away at the nearest point: the angle falls from 90° to 45°.
  const past = attached("2 3 10 0 0 1 1", "3 3 10 10 0 1 2");
  close(past.mean_root_angle_rad, Math.PI / 4 + Math.log(2) / 2);
  const split = attached("2 3 10 0 0 1 1", "3 3 10 1 0 1 2", "4 3 10 7 0 1 3", "5 3 10 10 0 1 4");
  close(split.mean_root_angle_rad, Number(past.mean_root_angle_rad));
  close(split.centripetal_bias, Number(past.centripetal_bias), 1e-5);
  // The whole line through the soma is half straight back and half straight out.
  close(attached("2 3 -10 0 0 1 1", "3 3 10 0 0 1 2").mean_root_angle_rad, Math.PI / 2);
});

test("recovers the centripetal bias that root angles were drawn from", () => {
  for (const bias of [-2, 0, 0.5, 2, 5, 15]) {
    const count = 20_000;
    const segments = Array.from({ length: count }, (_, index) => {
      // The angle at an even step through the distribution, on a very short segment far from the soma.
      const u = (index + 0.5) / count;
      const cosine = bias === 0 ? 2 * u - 1 : 1 + Math.log(u + (1 - u) * Math.exp(-2 * bias)) / bias;
      return radialSegment([1000, 0, 0], [1000 + 1e-3 * cosine, 1e-3 * Math.sqrt(1 - cosine ** 2), 0], [0, 0, 0])!;
    });
    close(rootAngles(segments)!.centripetalBias, bias, 0.02 * Math.max(1, Math.abs(bias)));
  }
});

test("reports a radius repeated on most points, but not in short tracings", () => {
  const line = (radii: number[]) => parseSwc(radii.map((radius, index) => `${index + 1} 6 ${index} 0 ${index % 2} ${radius} ${index || -1}`).join("\n"));
  const codes = (radii: number[]) => checkSwc(line(radii)).warnings.map(warning => warning.code);
  assert.deepEqual(codes([1, 2, 3, 4, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]), ["repeated_radius"]);
  assert.deepEqual(codes([1, 2, 3, 4, 5, 0.5, 0.5, 0.5, 0.5, 0.5]), []);
  assert.deepEqual(codes([1, 1, 1, 1, 1]), []);
  assert.deepEqual(codes(new Array(10).fill(0)), ["zero_radii"]);
});

/** Maximum order, mean branch length, mean tortuosity and partition asymmetry. */
const branchValues = (row: ReturnType<typeof attached>) =>
  [row.max_branch_order, row.mean_branch_length_um, row.mean_tortuosity, row.partition_asymmetry];

test("averages branches from fork to fork, without the line from the soma", () => {
  // A bent branch, 7 µm long but 5 µm straight, forks into a tip and a branch that forks again.
  const cell = attached("2 3 10 0 0 1 1", "3 3 13 0 0 1 2", "4 3 13 4 0 1 3", "5 3 13 14 0 1 4",
    "6 3 23 4 0 1 4", "7 3 23 14 0 1 6", "8 3 43 4 0 1 6");
  const [order, length, tortuosity, asymmetry] = branchValues(cell);
  assert.equal(order, 2);
  close(length, (7 + 10 + 10 + 10 + 20) / 5);
  close(tortuosity, (7 / 5 + 4) / 5);
  // The first fork splits its tips 1 and 2, and the second 1 and 1.
  assert.equal(asymmetry, 0.5);
  assert.deepEqual(branchValues(attached()), [null, null, null, null]);
  // A closed loop has a length but no straight line.
  assert.deepEqual(branchValues(attached("2 3 10 0 0 1 1", "3 3 20 0 0 1 2", "4 3 10 0 0 1 3")), [0, 20, null, null]);
});

test("starts branches at the edge of the soma zone when there is no soma", () => {
  const tree = parseSwc("1 6 0 0 0 1 -1\n2 6 4 0 0 1 1\n3 6 10 0 0 1 2\n4 6 20 0 0 1 3");
  const lengths = [5, 0].map(somaZoneUm => cellMorphology(tree, "zone", { somaZoneUm }).rows[0].mean_branch_length_um);
  // From the last point inside the zone, or from the root without a zone.
  assert.deepEqual(lengths, [16, 20]);
});

test("measures partition asymmetry from tips, at two-way forks only", () => {
  /** A cell whose forks are given as parents, with every point at a different place. */
  const asymmetry = (...parents: number[]) =>
    attached("2 3 10 0 0 1 1", ...parents.map((parent, index) => `${index + 3} 3 ${10 + index} ${index + 1} 0 1 ${parent}`)).partition_asymmetry;
  // Two tips against three: the forks score 1/3, 0, 1 and 0.
  close(asymmetry(2, 2, 3, 3, 4, 4, 7, 7), (1 / 3 + 0 + 1 + 0) / 4);
  // A three-way fork is not scored, but its three tips count at the fork before it.
  close(asymmetry(2, 2, 3, 3, 3, 4, 4), (1 / 3 + 0) / 2);
  assert.equal(asymmetry(2, 2, 2), null);
});
