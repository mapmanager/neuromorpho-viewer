/** Verify the built public package against the audited Rolemage SWC snapshot. */

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  bifurcationAngles, parseSwc, radialCableLength, shollCrossings, terminalPathLengths,
} from "@mapmanager/morphology-analysis";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a directory containing the 136 standardized Rolemage SWCs.");
const files = (await readdir(directory)).filter(name => name.toLowerCase().endsWith(".swc")).sort();
assert.equal(files.length, 136);

let samples = 0;
let tips = 0;
let forks = 0;
let rootForks = 0;
let crossings = 0;
let maxCableError = 0;
for (const file of files) {
  const tree = parseSwc(await readFile(join(directory, file), "utf8"));
  assert.deepEqual(tree.root.point, [0, 0, 0], file);
  assert.ok(tree.nodes.every(node => node.type === 6), file);
  samples += tree.nodes.length;
  const maxRadius = tree.nodes.reduce((max, node) => Math.max(max, Math.hypot(...node.point)), 0);
  const radii = Array.from({ length: Math.floor(maxRadius / 10) + 1 }, (_, index) => (index + 1) * 10);
  const sholl = shollCrossings(tree, file, { radiiUm: radii });
  const shell = radialCableLength(tree, file, { shellEdgesUm: [0, ...radii] });
  const paths = terminalPathLengths(tree, file);
  const angles = bifurcationAngles(tree, file);

  // Sum direct edge distances and walk upstream from each tip independently.
  const edgeLengths = new Map(tree.nodes.slice(1).map(node => {
    const [x, y, z] = node.point;
    const [a, b, c] = tree.byId.get(node.parentId).point;
    return [node.id, Math.hypot(x - a, y - b, z - c)];
  }));
  const cable = [...edgeLengths.values()].reduce((sum, length) => sum + length, 0);
  const cableError = Math.abs(shell.rows.reduce((sum, row) => sum + row.cable_length_um, 0) - cable);
  maxCableError = Math.max(maxCableError, cableError);
  assert.ok(cableError <= 1e-8 + 1e-12 * cable, file);
  for (const row of paths.rows) {
    let expected = 0;
    let id = row.tip_node_id;
    while (id !== tree.root.id) {
      expected += edgeLengths.get(id);
      id = tree.byId.get(id).parentId;
    }
    assert.ok(Math.abs(row.path_length_um - expected) <= 1e-8 + 1e-12 * expected, file);
  }
  assert.equal(angles.diagnostics.length, 0, file);
  for (const row of angles.rows) {
    for (const angle of [row.local_angle_rad, row.remote_angle_rad]) {
      assert.ok(typeof angle === "number" && angle >= 0 && angle <= Math.PI, file);
    }
  }
  for (const row of sholl.rows) {
    assert.ok(Number.isInteger(row.crossing_count) && row.crossing_count >= 0, file);
    crossings += row.crossing_count;
  }
  assert.equal(sholl.rows.at(-1).crossing_count, 0, file);
  tips += paths.rows.length;
  forks += angles.rows.length;
  rootForks += angles.rows.filter(row => row.is_root_fork).length;
}
assert.deepEqual({ samples, tips, forks, rootForks },
  { samples: 383089, tips: 1502, forks: 1366, rootForks: 110 });
console.log({ cells: files.length, samples, tips, forks, rootForks, crossings, maxCableErrorUm: maxCableError });
