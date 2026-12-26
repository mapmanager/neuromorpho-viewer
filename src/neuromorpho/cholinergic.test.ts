/** The Ch+/Ch- special case stays limited to one paper. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cholinergicLabel, hasCholinergicLabels } from "./cholinergic.ts";

test("only PMID 39576005 has Ch+/Ch- labels", () => {
  assert.equal(hasCholinergicLabels("39576005"), true);
  for (const pmid of ["25980955", "39149491", null]) assert.equal(hasCholinergicLabels(pmid), false);
});

test("reads the label from whole cell_type entries", () => {
  const label = (cell_type: string[] | null) =>
    cholinergicLabel({ neuron_id: 1, neuron_name: "n", archive: "a", cell_type });
  assert.equal(label(["principal cell", "cholinergic"]), "Ch+");
  assert.equal(label(["principal cell", "Non-cholinergic", "basolateral amygdala-projecting"]), "Ch-");
  assert.equal(label(["principal cell"]), null);
  assert.equal(label(null), null);
});
