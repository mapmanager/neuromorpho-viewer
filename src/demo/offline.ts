/**
 * The copy of the site a browser stores for offline use, and how it moves to a new version.
 * Development has no stored copy, so nothing here acts in it.
 */

/** Held, shared, by every tab with cells open. A new version waits until no tab holds it. */
const WORK_LOCK = "neuromorpho-viewer-work";

const supported = import.meta.env.PROD && "serviceWorker" in navigator;
let working = false;

/**
 * Store the site in the browser for offline use, once per page. Call when cells are open, because its
 * 20 MB would slow down a new visitor's example.
 */
export function storeForOffline(): void {
  if (supported) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

/** Keep every tab on its current version until this page closes. Call when cells start to open. */
export function keepVersion(): void {
  if (!supported || working) return;
  working = true;
  void navigator.locks.request(WORK_LOCK, { mode: "shared" }, () => new Promise(() => {}));
}

/** Let a new version take over and reload the start screen, unless any tab has cells open. */
export async function updateWhenIdle(): Promise<void> {
  if (!supported) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!working) location.reload();
  });
  const takeOver = () => navigator.locks.request(WORK_LOCK, { ifAvailable: true }, lock => {
    if (lock) registration.waiting?.postMessage({ type: "SKIP_WAITING" });
  });
  const watchDownload = () => registration.installing?.addEventListener("statechange", () => void takeOver());
  registration.addEventListener("updatefound", watchDownload);
  watchDownload(); // The download may have started before this ran.
  void takeOver();
}
