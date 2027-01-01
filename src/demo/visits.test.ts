import assert from "node:assert/strict";
import { test } from "node:test";
import { visitAddress } from "./visits.ts";

test("a visit names the app and leaves out every query", () => {
  const sent = new URL(visitAddress("https://mapmanager.github.io/sanpy2-web/?collection=https://lab.org/private/#x", 1280));
  assert.deepEqual(Object.fromEntries(sent.searchParams), {
    p: "/neuromorpho-viewer", t: "Neuron Morphology Viewer", r: "https://mapmanager.github.io/sanpy2-web/", s: "1280",
  });
});
