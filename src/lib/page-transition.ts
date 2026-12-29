// Opening a product: its photo grows from the list into the product page (View Transitions API).
// Browsers without it, and people who asked for less motion, simply get the page.

type Transition = { ready: Promise<void>; updateCallbackDone: Promise<void>; finished: Promise<void> };
type TransitionDocument = Document & { startViewTransition?: (update: () => Promise<void>) => Transition };

/** The screen is frozen until the new page is in place, so never wait for it longer than this. */
const LONGEST_FREEZE_MS = 700;

let running = false;
let pageIsIn: (() => void) | null = null;

export const isTransitioning = () => running;

/** Called once the new page is on screen and scrolled to its top. */
export function pageShown() {
  pageIsIn?.();
  pageIsIn = null;
}

export const canTransition = () =>
  typeof (document as TransitionDocument).startViewTransition === "function" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `go` (a navigation), carrying `photo` across to the product page's main photo. */
export function transitionTo(go: () => void, photo: HTMLElement | null) {
  const root = document.documentElement;
  running = true;
  root.classList.add("opening-product");
  if (photo) photo.style.viewTransitionName = "product-photo";

  const transition = (document as TransitionDocument).startViewTransition!(
    () =>
      new Promise<void>((resolve) => {
        if (photo) photo.style.viewTransitionName = "";
        pageIsIn = resolve;
        window.setTimeout(resolve, LONGEST_FREEZE_MS);
        go();
      })
  );
  const done = () => {
    running = false;
    root.classList.remove("opening-product");
  };
  // A skipped transition rejects `ready`; the page has still changed, so there is nothing to report.
  transition.ready.catch(() => {});
  transition.finished.then(done, done);
}
