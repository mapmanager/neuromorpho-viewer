import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSwc } from "./parseSwc.ts";

test("CNG-style type-6 tree uses root as soma proxy", () => {
  const text = [
    "1 6 0 0 0 0.5 -1",
    "2 6 10 0 0 0.4 1",
    "3 6 20 0 0 0.3 2",
  ].join("\n");

  const parsed = parseSwc(text);

  assert.equal(parsed.qa.nodeCount, 3);
  assert.equal(parsed.qa.edgeCount, 2);
  assert.equal(parsed.qa.rootCount, 1);
  assert.equal(parsed.qa.somaProxy, "root");
  assert.equal(parsed.somaNodes.length, 1);
  assert.equal(parsed.somaNodes[0]?.id, 1);
  assert.deepEqual(parsed.qa.typesPresent, [6]);
  assert.ok(parsed.qa.totalLengthUm > 19);
});

test("type-1 soma nodes win over root proxy", () => {
  const text = [
    "1 1 0 0 0 1 -1",
    "2 3 5 0 0 0.4 1",
  ].join("\n");

  const parsed = parseSwc(text);
  assert.equal(parsed.qa.somaProxy, "type1");
  assert.equal(parsed.somaNodes[0]?.type, 1);
  assert.deepEqual(parsed.qa.typesPresent, [1, 3]);
});
