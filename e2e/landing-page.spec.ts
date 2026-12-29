/**
 * Everything a new visitor can click on the start screen. NeuroMorpho.Org and PubMed are simulated,
 * so the result depends only on this site.
 */
import { expect, test as base, type Page, type Route } from "@playwright/test";

const SWC = "1 1 0 0 0 5 -1\n2 3 10 0 0 1 1\n3 3 20 5 0 1 2\n4 3 20 -5 0 1 2\n5 3 30 8 2 1 3\n";
const cors = { "access-control-allow-origin": "*" };

/** Answer a request for the cells of a paper, 200 at a time as NeuroMorpho.Org does. */
function listCells(route: Route, total: number): Promise<void> {
  const page = Number(new URL(route.request().url()).searchParams.get("page"));
  const neuronResources = Array.from({ length: Math.min(200, total - page * 200) }, (_, index) => {
    const id = page * 200 + index + 1;
    return { neuron_id: id, neuron_name: `cell${id}`, archive: "Test", species: "mouse" };
  });
  return route.fulfill({ headers: cors, json: {
    ...(total && { _embedded: { neuronResources } }),
    page: { size: 200, totalElements: total, totalPages: Math.ceil(total / 200), number: page },
  } });
}

/** Decide how NeuroMorpho.Org answers a request for the cells of a paper. */
type NeuroMorpho = { list: (route: Route) => Promise<unknown> };

const test = base.extend<{ neuroMorpho: NeuroMorpho; startScreen: void }>({
  neuroMorpho: async ({ context }, use) => {
    const neuroMorpho: NeuroMorpho = { list: route => route.abort() };
    await context.route(url => !["127.0.0.1", ""].includes(url.hostname), route => route.abort());
    await context.route("https://neuromorpho.org/**", route => {
      const url = route.request().url();
      if (url.includes("/api/neuron/select")) return neuroMorpho.list(route);
      if (url.includes("/dableFiles/")) return route.fulfill({ headers: cors, body: SWC });
      return route.fulfill({ headers: cors, json: { n_stems: 1 } });
    });
    await use(neuroMorpho);
  },
  // Every test opens the start screen, and fails on any error in the page.
  startScreen: [async ({ page, neuroMorpho: _ }, use) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("");
    await expect(page.locator("#start-screen")).toBeVisible();
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});

const status = (page: Page) => page.locator("#status");
const prompt = (page: Page) => page.locator("#load-prompt");
const plotTitles = (page: Page) => page.locator("nice-pool .nicepool-plot .xtitle");

for (const [pmid, cells] of [["27706253", 41], ["39576005", 136]] as const) {
  test(`the example ${pmid} opens with its cells and plots, without NeuroMorpho.Org`, async ({ page }) => {
    await page.locator(`[data-example="${pmid}"]`).click();
    await expect(page.locator("#start-screen")).toBeHidden();
    await expect(plotTitles(page)).toHaveCount(4);
    await expect(status(page)).toHaveText(`${cells} of ${cells} SWCs loaded`, { timeout: 60_000 });
    await page.locator("#theme-toggle").evaluate((toggle: HTMLInputElement) => toggle.click());
    await expect(page.locator("nice-pool .nicepool-shell")).toHaveClass(/nicepool-theme-light/);
    await page.locator("#home").click();
    await expect(page.locator("#start-screen")).toBeVisible();
  });
}

test("the tour runs to its end", async ({ page }) => {
  await page.getByRole("link", { name: "Take a tour of an example" }).click();
  const next = page.locator(".driver-popover-next-btn");
  const title = page.locator(".driver-popover-title");
  await expect(title).toHaveText("Load cells");
  await expect(plotTitles(page)).toHaveCount(4);
  for (let last = false; !last;) {
    const shown = await title.innerText();
    last = shown === "Copy the numbers";
    await next.click();
    if (!last) await expect(title).not.toHaveText(shown);
  }
  await expect(page.locator(".driver-popover")).toHaveCount(0);
});

for (const [pmid, cells] of [["32463356", 14], ["25980955", 592]] as const) {
  test(`the paper link ${pmid} lists its cells`, async ({ page, neuroMorpho }) => {
    neuroMorpho.list = route => listCells(route, cells);
    await page.getByRole("link", { name: pmid }).click();
    await expect(status(page)).toHaveText(`${cells} neurons found`);
    await expect(prompt(page)).toBeHidden();
    await expect(page.locator("#prompt-gallery")).toHaveText(`Load all ${cells} cells`);
  });
}

test("the cells of a paper open in the gallery", async ({ page, neuroMorpho }) => {
  neuroMorpho.list = route => listCells(route, 14);
  await page.getByRole("link", { name: "32463356" }).click();
  await page.locator("#prompt-gallery").click();
  await expect(status(page)).toHaveText("14 of 14 SWCs loaded");
});

test("a slow NeuroMorpho.Org shows the seconds, the cells so far and an explanation", async ({ page, neuroMorpho }) => {
  let answer = () => {};
  neuroMorpho.list = async route => {
    if (route.request().url().includes("page=1")) await new Promise<void>(resolve => { answer = resolve; });
    return listCells(route, 592);
  };
  await page.clock.install();
  await page.locator("#pmid").fill("25980955");
  await page.locator("#fetch-pmid").click();
  await expect(prompt(page)).toContainText("Getting the cells of PMID 25980955");
  await expect(prompt(page)).toContainText("200 of 592 cells listed…");
  await page.clock.runFor(12_000);
  await expect(prompt(page)).toContainText(/listed… 1\d s/);
  await expect(prompt(page)).toContainText("NeuroMorpho.Org is responding slowly");
  answer();
  await expect(status(page)).toHaveText("592 neurons found");
});

test("one lost connection is tried again by itself", async ({ page, neuroMorpho }) => {
  let requests = 0;
  neuroMorpho.list = route => requests++ ? listCells(route, 14) : route.abort();
  await page.locator("#pmid").fill("32463356");
  await page.locator("#fetch-pmid").click();
  await expect(prompt(page)).toContainText("Trying again (1 of 2)");
  await expect(status(page)).toHaveText("14 neurons found");
});

test("without an answer the page says so, and Try again works", async ({ page, neuroMorpho }) => {
  await page.getByRole("link", { name: "32463356" }).click();
  await expect(prompt(page)).toContainText("Could not get PMID 32463356");
  await expect(prompt(page)).toContainText("NeuroMorpho.Org did not answer.");
  await prompt(page).getByRole("button", { name: "Back to the start screen" }).click();
  await expect(page.locator("#start-screen")).toBeVisible();
  await page.locator("#fetch-pmid").click();
  await expect(prompt(page)).toContainText("NeuroMorpho.Org did not answer.");
  neuroMorpho.list = route => listCells(route, 14);
  await prompt(page).getByRole("button", { name: "Try again" }).click();
  await expect(status(page)).toHaveText("14 neurons found");
});

test("a paper without cells says so", async ({ page, neuroMorpho }) => {
  neuroMorpho.list = route => listCells(route, 0);
  await page.locator("#pmid").fill("1");
  await page.locator("#pmid").press("Enter");
  await expect(prompt(page)).toContainText("No cells for PMID 1");
  await expect(prompt(page).getByRole("button", { name: "Try again" })).toBeHidden();
  await prompt(page).getByRole("button", { name: "Back to the start screen" }).click();
  await expect(page.locator("#start-screen")).toBeVisible();
});

test("Enter a paper's PMID goes to the box, which rejects other text", async ({ page }) => {
  await page.locator("#start-pmid").click();
  await expect(page.locator("#pmid")).toBeFocused();
  for (const text of ["", "abc"]) {
    await page.locator("#pmid").fill(text);
    await page.locator("#pmid").press("Enter");
    expect(await page.locator("#pmid").evaluate((box: HTMLInputElement) => box.validationMessage)).toContain("Enter a PMID");
  }
  await expect(page.locator("#start-screen")).toBeVisible();
});

test("an example that cannot download says so, and Try again works", async ({ page }) => {
  await page.route("**/example/*", route => route.abort());
  await page.locator('[data-example="27706253"]').click();
  await expect(prompt(page)).toContainText("Could not get the example");
  await expect(prompt(page)).not.toContainText("do not need NeuroMorpho.Org", { useInnerText: true });
  await page.unroute("**/example/*");
  await prompt(page).getByRole("button", { name: "Try again" }).click();
  await expect(plotTitles(page)).toHaveCount(4);
});

test("Open SWC opens a file", async ({ page }) => {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#open-swc").click()]);
  await chooser.setFiles({ name: "one.swc", mimeType: "text/plain", buffer: Buffer.from(SWC) });
  await expect(status(page)).toHaveText("SWC loaded");
});

test("Open a folder of SWC files asks for a folder", async ({ page }, info) => {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const folder = info.outputPath("cells");
  await mkdir(folder, { recursive: true });
  for (const name of ["a.swc", "b.swc", "c.swc"]) await writeFile(`${folder}/${name}`, SWC);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#start-folder").click()]);
  await chooser.setFiles(folder);
  await expect(status(page)).toHaveText("3 SWC file(s) opened");
});

test("every panel button works before cells are loaded", async ({ page }) => {
  for (const button of await page.locator("button[aria-controls]:visible").all()) {
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(`#${await button.getAttribute("aria-controls")}`)).toBeVisible();
  }
});

test("every link leads where it says", async ({ page, request }) => {
  const links = await page.locator("a:visible").evaluateAll(all => all.map(link => (link as HTMLAnchorElement).href));
  const site = new URL(page.url()).origin;
  expect(links.filter(link => !link.startsWith(site)).sort()).toEqual([
    "https://creativecommons.org/licenses/by/4.0/",
    "https://mapmanager.github.io/neuromorpho-viewer/docs/",
    "https://neuromorpho.org/",
    ...["25980955", "27706253", "32463356", "39576005"].map(pmid => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`),
  ]);
  const docs = await request.get("docs/");
  expect(await docs.text(), "Build the docs before this test").toContain("mkdocs");
});

test("the start screen fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.locator("#start-folder")).toBeInViewport();
});
