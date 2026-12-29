const SITE_ORIGINS = new Set(["https://3dprintit-eg.com", "https://www.3dprintit-eg.com"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The site itself, local development, and the deploy's own address (Netlify previews). */
export function isAllowedOrigin(origin, host) {
  if (!origin) return false;
  if (SITE_ORIGINS.has(origin)) return true;
  try {
    const url = new URL(origin);
    if (LOCAL_HOSTS.has(url.hostname)) return true;
    return Boolean(host) && url.protocol === "https:" && url.host === String(host).toLowerCase();
  } catch {
    return false;
  }
}

export function corsHeadersFor(origin, host) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
  if (isAllowedOrigin(origin, host)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
  }
  return headers;
}
