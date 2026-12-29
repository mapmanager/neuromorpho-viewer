/** Keep the tour in step with the page and the docs. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tourSteps } from "./tour.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const html = read("index.html");
/** Names in the Table list, which the page fills in when it opens. */
const tableNames = [...read("src/demo/analysis.ts").split("const tableLabels")[1].split("};")[0].matchAll(/: "([^"]+)"/g)]
  .map(match => match[1]);
/** Names inside the plots. NicePool is a separate project, so keep these in step by hand. */
const nicePoolNames = ["Preset", "Quick options", "Toggle tables panel", "Data", "Selection", "Plot 1 summary", "Copy Table"];

test("every step highlights something on the page", () => {
  for (const { target, panel } of tourSteps) {
    for (const id of [target, panel]) if (id) assert.ok(html.includes(`id="${id}"`), `index.html has no #${id}`);
  }
});

test("the tour names every toolbar button", () => {
  const rail = html.split('<nav id="tool-rail"')[1].split("</nav>")[0];
  const buttons = [...rail.matchAll(/<button[^>]* title="([^"]+)"/g)].map(match => match[1]);
  const listed = [...tourSteps.find(({ target }) => target === "tool-rail")!.text.matchAll(/<li><b>([^<]+)/g)];
  assert.ok(buttons.length > 0);
  assert.deepEqual(listed.map(match => match[1]), buttons);
});

test("the tour names every table", () => {
  const listed = [...tourSteps.find(({ target }) => target === "table-row")!.text.matchAll(/<li><b>([^<]+)/g)];
  assert.ok(tableNames.length > 0);
  assert.deepEqual(listed.map(match => match[1]), tableNames);
});

test("names in bold are words on the page", () => {
  const visible = [html.split("<body>")[1], ...tableNames, ...nicePoolNames].join("\n");
  for (const { text } of tourSteps) {
    for (const [, name] of text.matchAll(/<b>([^<]+)<\/b>/g)) assert.ok(visible.includes(name), `"${name}" is not in index.html`);
  }
});

test("every docs link leads to a page and section that exist", () => {
  for (const { docs } of tourSteps) {
    const [path, section] = docs.split("#");
    const page = read(`docs/${path ? path.replace(/\/$/, "") : "index"}.md`);
    const sections = [...page.matchAll(/^#+ (.+)$/gm)]
      .map(match => match[1].toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-"));
    if (section) assert.ok(sections.includes(section), `${docs} is not in the docs`);
  }
});

test("the page and the docs link to the tour", () => {
  assert.equal(html.match(/href="\?example=1&amp;tour=1"/g)?.length, 2);
  assert.match(read("docs/index.md"), /neuromorpho-viewer\/\?example=1&tour=1\)/);
});
