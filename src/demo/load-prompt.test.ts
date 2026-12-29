import assert from "node:assert/strict";
import { test } from "node:test";
import { waitingText } from "./load-prompt.ts";

test("the wait counts seconds and explains a slow answer after ten", () => {
  assert.deepEqual(waitingText("Asking…", 0), { step: "Asking…", note: "" });
  assert.deepEqual(waitingText("Asking…", 9), { step: "Asking… 9 s", note: "" });
  assert.match(waitingText("Asking…", 10).note, /responding slowly/);
});
