/** Describe the current build for the Info panel. Runs in Node when the site is built, never in the page. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ALGORITHM_VERSION } from "../../packages/morphology-analysis/src/index.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Read the newest release from the changelog. Git tags cannot be used, because the site
 * is built before a release is tagged.
 * @param changelog - Text of `CHANGELOG.md`.
 * @returns The newest version, and whether anything is listed under Unreleased.
 * @throws If no release is listed.
 */
export function readRelease(changelog: string): { version: string; unreleased_changes: boolean } {
  const release = /^## (\d+\.\d+\.\d+) /m.exec(changelog);
  if (!release) throw new Error("CHANGELOG.md lists no release, such as \"## 0.1.0 (2026-12-27)\"");
  return { version: release[1], unreleased_changes: /^- /m.test(changelog.slice(0, release.index)) };
}

/** Short commit of a checkout, ending in `-dirty` when it has uncommitted edits. Null outside git. */
function commitOf(folder: string): string | null {
  try {
    return execFileSync("git", ["describe", "--always", "--dirty", "--exclude=*"], {
      cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Collect what identifies this build, as indented JSON.
 * @param nicePoolFolder - Checkout that holds NicePool, or null when the plots are not included.
 */
export function buildInfo(nicePoolFolder: string | null): string {
  return JSON.stringify({
    ...readRelease(readFileSync(`${ROOT}CHANGELOG.md`, "utf8")),
    commit: commitOf(ROOT),
    built: `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    algorithm_version: ALGORITHM_VERSION,
    nicepool_commit: nicePoolFolder && commitOf(nicePoolFolder),
  }, null, 2);
}
