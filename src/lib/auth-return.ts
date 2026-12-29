import { sessionStore } from "@/lib/storage";

/** Where to go after signing in with Google, which leaves the site and loses the page's own state. */
const KEY = "auth_return_to";

function isOwnPath(path: unknown): path is string {
  return typeof path === "string" && /^\/(?![/\\])/.test(path);
}

/** Call right before leaving for Google. No path clears an old one from an abandoned attempt. */
export function rememberAuthReturn(path?: string) {
  if (isOwnPath(path)) sessionStore.setItem(KEY, path);
  else sessionStore.removeItem(KEY);
}

/** The saved path, once. */
export function takeAuthReturn(): string | null {
  const path = sessionStore.getItem(KEY);
  sessionStore.removeItem(KEY);
  return isOwnPath(path) ? path : null;
}
