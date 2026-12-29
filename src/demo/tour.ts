/**
 * Guided tour of the viewer, run on the first example. `main.ts` starts it for `?example=1&tour=1`.
 * A step says what a part of the page is, in a sentence or two. How and why belong in the docs it links to.
 */

const DOCS_URL = "https://mapmanager.github.io/neuromorpho-viewer/docs/";

/** Panels a step can open before it is shown. */
export type TourPanel = "analysis-panel" | "pooled-plots";

/** One stop of the tour. */
export type TourStep = {
  /** `id` of the element to highlight, in `index.html`. */
  target: string;
  title: string;
  /** Trusted HTML. Name buttons and panels exactly as the page does. */
  text: string;
  /** Docs page and section to read next, relative to the docs site. */
  docs: string;
  /** Panel to open first, when the target is inside one. */
  panel?: TourPanel;
  /** Stop clicks on the target that would replace the example during the tour. */
  lookOnly?: boolean;
};

/** The tour, in order. `tour.test.ts` checks it against the page and the docs. */
export const tourSteps: readonly TourStep[] = [
  {
    target: "load-cells", title: "Load cells", docs: "#cells-from-a-paper", lookOnly: true,
    text: "Type a paper's <b>PMID</b> and press <b>Fetch</b> to get its cells from NeuroMorpho.Org. Or open your own SWC file or folder. Your files are never uploaded.",
  },
  {
    target: "catalog", title: "The cells", docs: "#cells-from-a-paper",
    text: "Each row is one cell. Click a row to select it, or a column heading to sort the cells.",
  },
  {
    target: "view-switch", title: "One cell or all of them", docs: "#cells-from-a-paper",
    text: "<b>Single</b> shows the selected cell. <b>Gallery</b> shows every cell side by side. Drag a cell to turn it in 3D.",
  },
  {
    target: "tool-rail", title: "Panels", docs: "#get-started",
    text: `Each button opens or closes a panel.
      <ul>
        <li><b>Collection</b>: the paper your cells come from</li>
        <li><b>File</b>: details of the selected cell</li>
        <li><b>Analysis</b>: check and measure cells</li>
        <li><b>Pooled plots</b>: compare cells</li>
        <li><b>Info</b>: about this site, and this tour</li>
      </ul>`,
  },
  {
    target: "analysis-panel", title: "Measure cells", docs: "#measure-and-plot", panel: "analysis-panel",
    text: "Under <b>Source</b>, choose <b>Selected cell</b> or <b>All cells</b>. <b>Check SWC files</b> lists anything unusual, and <b>Run all analyses</b> measures the cells. Then download or copy the tables under <b>Results</b>.",
  },
  {
    target: "toggle-plots", title: "Open and close the plots", docs: "analysis-tables/", panel: "pooled-plots",
    text: "<b>Pooled plots</b> shows the measurements of all your cells together. It opens by itself when an analysis finishes.",
  },
  {
    target: "pooled-plots", title: "Compare cells", docs: "analysis-tables/", panel: "pooled-plots",
    text: "Click a point to find that cell in the gallery and the table of cells.",
  },
  {
    target: "table-row", title: "Choose a table", docs: "analysis-tables/", panel: "pooled-plots",
    text: `Each <b>Table</b> measures something different.
      <ul>
        <li><b>Per cell</b>: overall size and branching</li>
        <li><b>Sholl</b>: how many branches reach each distance from the soma</li>
        <li><b>Radial cable</b>: where the cable is around the soma</li>
        <li><b>Tips</b>: how far branch endings are from the soma</li>
        <li><b>Angles</b>: how wide branches split</li>
      </ul>`,
  },
  {
    target: "nicepool-result", title: "Change the plots", docs: "analysis-tables/", panel: "pooled-plots",
    text: "<b>Preset</b> changes all the plots at once. To change one plot, or copy it as an image, click the plot and then <b>Quick options</b> at the top right.",
  },
  {
    target: "nicepool-result", title: "Copy the numbers", docs: "analysis-tables/#download-or-copy", panel: "pooled-plots",
    text: `Press <b>Toggle tables panel</b> at the bottom right.
      <ul>
        <li><b>Data</b>: the measurements of every cell</li>
        <li><b>Selection</b>: the points you selected</li>
        <li><b>Plot 1 summary</b>: statistics for that plot. Click another plot to see its summary.</li>
      </ul>
      <b>Copy Table</b> copies the open tab, ready to paste into a spreadsheet.`,
  },
];

/**
 * Start the tour on the cells already shown.
 * @param openPanel - Opens a panel, or does nothing if it is open.
 */
export async function startTour(openPanel: (panel: TourPanel) => void): Promise<void> {
  const [{ driver }] = await Promise.all([import("driver.js"), import("driver.js/dist/driver.css")]);
  driver({
    popoverClass: "tour",
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    overlayClickBehavior: "none", // A stray click should not end the tour. Close and Esc do.
    steps: tourSteps.map(({ target, title, text, docs, panel, lookOnly }) => ({
      element: () => {
        if (panel) openPanel(panel); // Before the target is measured.
        return document.getElementById(target)!;
      },
      disableActiveInteraction: lookOnly ?? false,
      popover: {
        title,
        description: `${text} <a href="${DOCS_URL}${docs}" target="_blank" rel="noopener noreferrer">Read more</a>`,
      },
    })),
  }).drive();
}
