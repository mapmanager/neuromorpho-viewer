import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { askNeuroMorpho, NO_ANSWER } from "./request.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Answer each request with the next item: an HTTP status, or null for a lost connection. */
function answers(...items: (number | null)[]): { asked: () => number } {
  let asked = 0;
  globalThis.fetch = async () => {
    const item = items[asked++];
    if (item == null) throw new TypeError("Failed to fetch");
    return new Response("cells", { status: item });
  };
  return { asked: () => asked };
}
const text = (response: Response) => response.text();

test("a lost connection and a server error are tried again", async () => {
  const server = answers(null, 503, 200);
  const retries: string[] = [];
  const answer = await askNeuroMorpho("https://x.test", text,
    { onRetry: (attempt, of) => retries.push(`${attempt} of ${of}`) }, [0, 0]);
  assert.equal(answer, "cells");
  assert.deepEqual(retries, ["1 of 2", "2 of 2"]);
  assert.equal(server.asked(), 3);
});

test("it gives up after the last try, and says who did not answer", async () => {
  const server = answers(null, null, null, 200);
  await assert.rejects(askNeuroMorpho("https://x.test", text, { onRetry: () => {} }, [0, 0]), { message: NO_ANSWER });
  assert.equal(server.asked(), 3);
});

test("without onRetry it asks once", async () => {
  const server = answers(null, 200);
  await assert.rejects(askNeuroMorpho("https://x.test", text), { message: NO_ANSWER });
  assert.equal(server.asked(), 1);
});

test("an answer such as 404 is not tried again", async () => {
  const server = answers(404, 200);
  await assert.rejects(askNeuroMorpho("https://x.test", text, { onRetry: () => {} }, [0]), /HTTP 404/);
  assert.equal(server.asked(), 1);
});

test("a connection lost while reading is tried again", async () => {
  answers(200, 200);
  let reads = 0;
  const read = async () => { if (!reads++) throw new TypeError("network error"); return "cells"; };
  assert.equal(await askNeuroMorpho("https://x.test", read, { onRetry: () => {} }, [0]), "cells");
});

test("an aborted request stops without a new try", async () => {
  const server = answers(null, 200);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(askNeuroMorpho("https://x.test", text, { signal: stop.signal, onRetry: () => {} }, [0]), { name: "AbortError" });
  assert.equal(server.asked(), 0);
});
