import assert from "node:assert/strict";
import { test } from "node:test";
import { citationFrom, fetchCitation } from "./pubmed.ts";

const people = (...names: string[]) => names.map(name => ({ name, authtype: "Author" }));

test("cites one, two or more authors by family name and year", () => {
  const cite = (...names: string[]) =>
    citationFrom({ title: "A title.", pubdate: "2016 Oct 5", authors: people(...names) })?.reference;
  assert.equal(cite("Staiger JF", "Loucif AJ", "Schubert D", "Möck M"), "Staiger et al., 2016");
  assert.equal(cite("de Sousa AA", "Dos Reis RR"), "de Sousa and Dos Reis, 2016");
  assert.equal(cite("Smith AB Jr"), "Smith, 2016");
  assert.equal(cite("Østergaard Ø"), "Østergaard, 2016");
});

test("keeps the name of a group, and drops the final period of a title", () => {
  const authors = [{ name: "MICrONS Consortium", authtype: "CollectiveName" }];
  assert.deepEqual(citationFrom({ title: "A title.", pubdate: "2025", authors }),
    { reference: "MICrONS Consortium, 2025", title: "A title" });
});

test("gives no citation when something is missing", () => {
  const authors = people("Staiger JF");
  for (const summary of [{}, { title: "T", pubdate: "2016" }, { title: "T", authors }, { pubdate: "2016", authors },
    { title: "T", pubdate: "", authors }, { title: "T", pubdate: "2016", authors: [] }]) {
    assert.equal(citationFrom(summary), null);
  }
});

test("sends only the PMID, and reports a failed request", async context => {
  const urls: string[] = [];
  let response = Response.json({ result: { 1: { title: "T.", pubdate: "2020", authors: people("Rancz E") } } });
  context.mock.method(globalThis, "fetch", async (url: string) => { urls.push(url); return response; });
  assert.deepEqual(await fetchCitation("1"), { reference: "Rancz, 2020", title: "T" });
  assert.deepEqual([...new URL(urls[0]).searchParams], [["db", "pubmed"], ["id", "1"], ["retmode", "json"]]);
  response = Response.json({ result: { uids: [] } });
  assert.equal(await fetchCitation("1"), null);
  response = new Response("", { status: 429 });
  await assert.rejects(fetchCitation("1"), /HTTP 429/);
});
