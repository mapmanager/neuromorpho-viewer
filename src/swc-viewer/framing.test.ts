/** Framing decides the scale of a gallery tile. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitDistance, framingOf } from "./framing.ts";
import type { SwcNode } from "./types.ts";

const node = (id: number, x: number, y: number, z: number, r: number): SwcNode => ({ id, type: 3, x, y, z, r, parent: -1 });

test("a tracing is framed by its bounding box, including node radii", () => {
  // The box runs from -1 to 31, -1 to 41 and -1 to 1.
  const { center, radius } = framingOf([node(1, 0, 0, 0, 1), node(2, 30, 40, 0, 1)]);
  assert.deepEqual(center.toArray(), [15, 20, 0]);
  assert.ok(Math.abs(radius - Math.hypot(32, 42, 2) / 2) < 1e-9);
});

test("a single point still gets a usable view", () => {
  assert.equal(framingOf([node(1, 5, 5, 5, 0.2)]).radius, 10);
});

test("distance grows with the size, and a narrow tile needs more", () => {
  assert.ok(Math.abs(fitDistance(600, 2) / fitDistance(200, 2) - 3) < 1e-9);
  assert.equal(fitDistance(200, 2), fitDistance(200, 1));
  assert.ok(fitDistance(200, 0.5) > fitDistance(200, 1));
});
