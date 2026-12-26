/** Keep analysis runs in this browser with IndexedDB. One record per run, holding all its cells and tables. */
import type { AnalysisRun } from "./analysis-run.ts";

// Every mapmanager.github.io page shares one origin, so the name must be specific to this app.
const DATABASE = "neuromorpho-viewer";
const STORE = "runs";
/** Holds everything the run list shows, so listing never reads the tables. */
const INDEX = "by_pmid";

/** One saved run as listed, without its tables. */
export type SavedRun = { id: number; label: string; created_at: string };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { autoIncrement: true })
        .createIndex(INDEX, ["pmid", "created_at", "label"]);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Run one transaction and resolve with its request's result once the data is committed. */
async function transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/** List the saved runs of one PMID, newest first. */
export async function listSavedRuns(pmid: string): Promise<SavedRun[]> {
  const runs: SavedRun[] = [];
  await transact("readonly", store => {
    // An empty array sorts after every string, so this range covers all keys starting with the PMID.
    const request = store.index(INDEX).openKeyCursor(IDBKeyRange.bound([pmid], [pmid, []]), "prev");
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const [, created_at, label] = cursor.key as [string, string, string];
      runs.push({ id: cursor.primaryKey as number, label, created_at });
      cursor.continue();
    };
    return request;
  });
  return runs;
}

/** Save a run as a new entry and return its ID. */
export async function saveRun(run: AnalysisRun): Promise<number> {
  return await transact("readwrite", store => store.add(run)) as number;
}

/** Load one saved run. @throws If it no longer exists. */
export async function loadSavedRun(id: number): Promise<AnalysisRun> {
  const run = await transact<AnalysisRun | undefined>("readonly", store => store.get(id));
  if (!run) throw new Error("This saved run no longer exists.");
  return run;
}

/** Permanently delete one saved run. */
export async function deleteSavedRun(id: number): Promise<void> {
  await transact("readwrite", store => store.delete(id));
}
