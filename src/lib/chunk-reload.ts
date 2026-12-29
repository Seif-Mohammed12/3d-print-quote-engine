import { sessionStore } from "@/lib/storage";

const KEY = "page-file-reload";
const MIN_GAP_MS = 60_000;

/** A page's own file didn't download: no connection, or the site was updated since this tab opened. */
export function isPageFileError(error: unknown) {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|importing a module script failed|module script|preload css|ChunkLoadError|valid JavaScript MIME type/i.test(text);
}

/**
 * Whether to reload by itself, at most once a minute. Never when offline (the browser would show its
 * own error page), and never when the time can't be saved, which would reload forever.
 */
export function shouldReloadForNewFiles(error: unknown, now = Date.now()) {
  if (!isPageFileError(error) || navigator.onLine === false) return false;
  const last = Number(sessionStore.getItem(KEY) || 0);
  if (now - last < MIN_GAP_MS) return false;
  return sessionStore.setItem(KEY, String(now));
}
