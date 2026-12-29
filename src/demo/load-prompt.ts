/** The message in the middle of the page while cells load, and when they cannot. */

/** Seconds before a slow answer is explained. */
const SLOW_AFTER = 10;

/** What to tell someone who has waited `seconds`. */
export function waitingText(step: string, seconds: number): { step: string; note: string } {
  return {
    step: seconds ? `${step} ${seconds} s` : step,
    note: seconds >= SLOW_AFTER ? "NeuroMorpho.Org is responding slowly. This can take a minute or more." : "",
  };
}

function find<T extends HTMLElement>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

/**
 * Connect the message to its element, `#load-prompt` in index.html.
 * @param onBack - Returns to the start screen.
 */
export function mountLoadPrompt(root: HTMLElement, onBack: () => void): {
  /** Show that loading has started, with a running count of seconds. */
  wait: (title: string, step: string) => void;
  /** Change what is being waited for. The count goes on. */
  step: (step: string) => void;
  /**
   * Show what went wrong. Without `retry` there is no Try again button. `aboutNeuroMorpho` adds that
   * the examples work without NeuroMorpho.Org.
   */
  fail: (title: string, message: string, options: { retry?: () => void; aboutNeuroMorpho: boolean }) => void;
  hide: () => void;
} {
  const title = find(root, "h2");
  const stepEl = find(root, "[data-step]");
  const note = find(root, "[data-note]");
  const choices = find(root, "[data-choices]");
  const hint = find(root, "[data-hint]");
  const retryButton = find<HTMLButtonElement>(root, "[data-retry]");
  let timer: ReturnType<typeof setInterval> | undefined;
  let started = 0;
  let current = "";
  let retryLoad: (() => void) | undefined;

  function draw(): void {
    const text = waitingText(current, Math.floor((performance.now() - started) / 1000));
    stepEl.textContent = text.step;
    note.textContent = text.note;
  }
  function open(heading: string, failed: boolean): void {
    clearInterval(timer);
    title.textContent = heading;
    choices.hidden = !failed;
    root.hidden = false;
  }
  function hide(): void {
    clearInterval(timer);
    root.hidden = true;
  }

  retryButton.addEventListener("click", () => {
    hide();
    retryLoad?.();
  });
  find(root, "[data-back]").addEventListener("click", () => {
    hide();
    onBack();
  });

  return {
    wait(heading, step) {
      open(heading, false);
      started = performance.now();
      current = step;
      draw();
      timer = setInterval(draw, 1000);
    },
    step(step) {
      current = step;
      draw();
    },
    fail(heading, message, { retry, aboutNeuroMorpho }) {
      open(heading, true);
      stepEl.textContent = message;
      note.textContent = "";
      retryLoad = retry;
      retryButton.hidden = !retry;
      hint.hidden = !aboutNeuroMorpho;
    },
    hide,
  };
}
