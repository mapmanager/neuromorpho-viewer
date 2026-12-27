/** Runs the command-line tool on small folders, as a user would. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "swc-cli-"));
after(() => rmSync(root, { recursive: true }));

const run = (...args: string[]) => spawnSync(process.execPath,
  ["--experimental-strip-types", "--no-warnings", fileURLToPath(new URL("./cli.ts", import.meta.url)), ...args],
  { cwd: root, encoding: "utf8" });
const lines = (name: string) => readFileSync(join(root, "out", name), "utf8").trimEnd().split("\n");

test("writes one CSV per table for a folder and its subfolders", () => {
  mkdirSync(join(root, "cells", "treated"), { recursive: true });
  const swc = "1 1 0 0 2 5 -1\n2 3 9 0 2 1 1\n3 3 30 9 2 1 2\n4 3 30 -9 2 1 2";
  writeFileSync(join(root, "cells", "a10.swc"), swc);
  writeFileSync(join(root, "cells", "a2.SWC"), swc);
  writeFileSync(join(root, "cells", "treated", "b, 1.swc"), swc);
  writeFileSync(join(root, "cells", "broken.swc"), "1 3 0 0 0 1 -1\n2 3 5 0 0 1 9");
  writeFileSync(join(root, "cells", ".hidden.swc"), "not a cell");
  writeFileSync(join(root, "cells", "notes.txt"), "not a cell");

  const { status, stdout, stderr } = run("cells", "--out", "out", "--radial-step", "20");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Measured 3 of 4 files/);
  assert.match(stderr, /Skipped broken\.swc: .*Missing parent/);
  assert.deepEqual(readdirSync(join(root, "out")).sort(), [
    "bifurcation_angles.csv", "cell_morphology.csv", "files.csv", "radial_cable_length.csv",
    "settings.json", "sholl_crossings.csv", "terminal_path_lengths.csv",
  ]);

  const [header, first] = lines("cell_morphology.csv").map(line => line.split(","));
  assert.equal(lines("cell_morphology.csv").length, 4);
  assert.equal(first[header.indexOf("branch_point_count")], "1");
  assert.equal(first[header.indexOf("hull_volume_um3")], ""); // A flat cell has no volume.
  assert.equal(lines("sholl_crossings.csv").length, 1 + 3 * 2); // Radii 20 and 40.

  const files = lines("files.csv");
  assert.match(files[1], /^a2\.SWC,measured,one_point,0,0,2,/);
  assert.match(files[2], /^a10\.swc,/);
  assert.match(files[3], /^"treated\/b, 1\.swc",measured/);
  assert.match(files[4], /^broken\.swc,skipped,,,,,/);
  assert.deepEqual(JSON.parse(lines("settings.json").join("\n")).settings, { radialStepUm: 20, somaZoneUm: 5 });
});

test("explains wrong input and writes nothing", () => {
  mkdirSync(join(root, "empty"));
  for (const [args, message] of [
    [[], /Usage/], [["cells"], /--out/], [["empty", "--out", "no"], /No SWC files/], [["missing", "--out", "no"], /ENOENT/],
    [["cells", "--out", "no", "--radial-step", "0"], /above 0/], [["cells", "--out", "no", "--soma-zone", "wide"], /0 or more/],
  ] as const) {
    const { status, stderr } = run(...args);
    assert.equal(status, 1);
    assert.match(stderr, message);
  }
  assert.ok(!readdirSync(root).includes("no"));
  assert.match(run("--help").stdout, /Usage/);
});
