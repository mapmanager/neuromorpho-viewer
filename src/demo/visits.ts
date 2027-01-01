/**
 * Count visits to the public site with GoatCounter, without cookies.
 * GoatCounter's own script also sends the page's query, so this sends the visit itself and leaves it out.
 */

/**
 * Build the address that counts one visit.
 * @param referrer Page the visitor came from, or an empty string.
 * @param width Screen width in pixels.
 * @returns GoatCounter address naming only the app, the referring page without its query, and the width.
 */
export function visitAddress(referrer: string, width: number): string {
  const values = new URLSearchParams({
    p: "/neuromorpho-viewer", t: "Neuron Morphology Viewer", r: referrer.split(/[?#]/)[0]!, s: String(width),
  });
  return `https://cudmore.goatcounter.com/count?${values}`;
}

/** Count this visit on the public site only, leaving out local copies and automated browsers. */
export function countVisit(): void {
  if (location.hostname !== "mapmanager.github.io" || navigator.webdriver) return;
  navigator.sendBeacon(visitAddress(document.referrer, screen.width));
}
