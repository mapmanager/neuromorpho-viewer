/** Ask NeuroMorpho.Org for something, with errors that say what went wrong. */

/** Shown when no answer arrives. Browsers do not tell a page why. */
export const NO_ANSWER = "NeuroMorpho.Org did not answer. It may be down or busy, or you may be offline.";

/** Pauses before the second and third try, in milliseconds. */
const RETRY_DELAYS = [1000, 3000];
/** Longest wait for one answer, in milliseconds. */
const TIME_LIMIT = 90_000;

export type RequestOptions = {
  signal?: AbortSignal;
  /** Try again after a lost connection or a server error. Called before each new try, from 1 to `retries`. */
  onRetry?: (attempt: number, retries: number) => void;
};

/**
 * Fetch an address and read its answer.
 * @param read - Reads the body, so a connection lost halfway also counts as no answer.
 * @throws When the request is aborted, or with a message to show when NeuroMorpho.Org fails.
 */
export async function askNeuroMorpho<T>(
  url: string | URL, read: (response: Response) => Promise<T>, { signal, onRetry }: RequestOptions = {},
  delays: readonly number[] = RETRY_DELAYS,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    let problem: string;
    // One signal for both reasons to stop. `AbortSignal.any` would leave out Safari before 17.4.
    const stop = new AbortController();
    const abort = () => stop.abort();
    signal?.addEventListener("abort", abort);
    let late = false;
    const limit = setTimeout(() => { late = true; abort(); }, TIME_LIMIT);
    try {
      signal?.throwIfAborted();
      const response = await fetch(url, { signal: stop.signal });
      if (response.ok) return await read(response);
      problem = `NeuroMorpho.Org answered with an error (HTTP ${response.status}).`;
      if (response.status < 500) throw new Error(problem);
    } catch (error) {
      signal?.throwIfAborted();
      if (late) throw new Error(NO_ANSWER); // Already a long wait, so no new try.
      if (!(error instanceof TypeError)) throw error; // `fetch` reports a lost connection as a TypeError.
      problem = NO_ANSWER;
    } finally {
      clearTimeout(limit);
      signal?.removeEventListener("abort", abort);
    }
    if (!onRetry || attempt >= delays.length) throw new Error(problem);
    onRetry(attempt + 1, delays.length);
    await new Promise(resolve => setTimeout(resolve, delays[attempt]));
    signal?.throwIfAborted();
  }
}
