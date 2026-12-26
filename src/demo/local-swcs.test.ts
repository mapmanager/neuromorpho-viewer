/** Listing SWC files picked from this computer. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readLocalSwcs } from "./local-swcs.ts";

function file(path: string, text: string): File {
  const result = new File([text], path.split("/").at(-1)!);
  Object.defineProperty(result, "webkitRelativePath", { value: path.includes("/") ? path : "" });
  return result;
}

test("lists SWC files in path order with their folder, and ignores other files", async () => {
  const { neurons, texts } = await readLocalSwcs([
    file("cells/wt/c10.swc", "ten"), file("cells/wt/c2.SWC", "two"), file("cells/notes.txt", "no"),
    file("cells/._c2.swc", "no"), file("cells/ko/c2.swc", "other"),
  ]);
  assert.deepEqual(neurons.map(({ neuron_id, neuron_name, archive }) => [neuron_id, neuron_name, archive, texts.get(neuron_id)]), [
    [1, "c2.swc", "cells/ko", "other"], [2, "c2.SWC", "cells/wt", "two"], [3, "c10.swc", "cells/wt", "ten"],
  ]);
  assert.deepEqual((await readLocalSwcs([file("one.swc", "x")])).neurons.map(neuron => neuron.archive), ["Local file"]);
  assert.deepEqual((await readLocalSwcs([file("a.txt", "x")])).neurons, []);
});
