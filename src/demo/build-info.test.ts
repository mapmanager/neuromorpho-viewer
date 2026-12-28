import assert from "node:assert/strict";
import test from "node:test";
import { ALGORITHM_VERSION } from "../../packages/morphology-analysis/src/index.ts";
import { buildInfo, readRelease } from "./build-info.ts";

test("the newest release is read from the changelog", () => {
  const releases = "## 0.2.0 (2027-01-02)\n\n- New.\n\n## 0.1.0 (2026-12-27)\n\n- First.\n";
  assert.deepEqual(readRelease(`# Changelog\n\n## Unreleased\n\n${releases}`), { version: "0.2.0", unreleased_changes: false });
  assert.deepEqual(readRelease(`# Changelog\n\n## Unreleased\n\n### Added\n\n- More.\n\n${releases}`), { version: "0.2.0", unreleased_changes: true });
  assert.throws(() => readRelease("# Changelog\n\n## Unreleased\n"), /no release/);
});

test("build details come from this repository, and allow a build without plots", () => {
  const info = JSON.parse(buildInfo(null));
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.equal(info.algorithm_version, ALGORITHM_VERSION);
  assert.equal(info.nicepool_commit, null);
  assert.match(info.built, /^\d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
});
