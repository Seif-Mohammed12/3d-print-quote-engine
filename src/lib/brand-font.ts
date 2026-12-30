// The brand font loads after the first paint (see index.html). Anything that would
// change size when it arrives can wait for it here, but never longer than maxWait.
export function brandFontReady(maxWait = 3000): Promise<void> {
  if (!document.fonts?.load) return Promise.resolve();

  const sheet = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
  // index.html switches the sheet from print to all once it has arrived.
  const sheetReady =
    !sheet || sheet.media !== "print"
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          sheet.addEventListener("load", () => resolve(), { once: true });
          sheet.addEventListener("error", () => resolve(), { once: true });
        });
  const font = sheetReady.then(() => document.fonts.load('400 14px "Host Grotesk"')).catch(() => undefined);
  const limit = new Promise<void>((resolve) => setTimeout(resolve, maxWait));
  return Promise.race([font, limit]).then(() => undefined);
}
