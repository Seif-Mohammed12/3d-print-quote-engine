// The public product list is kept on Netlify's servers so visitors never wait for the database.
// Saving a change in the admin clears that copy, so the shop shows it straight away.

const CATALOGUE_TAG = "products-catalog";
const PURGE_TIMEOUT_MS = 3000;

// Fresh for a minute. After that visitors still get the kept copy at once while Netlify fetches a
// new one behind the scenes, so even if clearing it ever fails, the shop catches up by itself.
export const CATALOGUE_CACHE_HEADERS = {
  "Netlify-CDN-Cache-Control": "public, durable, max-age=60, stale-while-revalidate=86400",
  "Netlify-Cache-Tag": CATALOGUE_TAG,
  "Netlify-Vary": "query=brand",
};

/** Clears the kept product list. Never throws: the admin's change is already saved. */
export async function clearCatalogueCache(context) {
  // Netlify hands these to the function when it runs there; locally there is nothing to clear.
  const token = context?.clientContext?.custom?.purge_api_token;
  const siteId = process.env.SITE_ID;
  if (!token || !siteId) return false;
  try {
    const res = await fetch("https://api.netlify.com/api/v1/purge", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ site_id: siteId, cache_tags: [CATALOGUE_TAG] }),
      signal: AbortSignal.timeout(PURGE_TIMEOUT_MS),
    });
    if (!res.ok) console.error("Clearing the product list copy failed:", res.status);
    return res.ok;
  } catch (err) {
    console.error("Clearing the product list copy failed:", err?.message || err);
    return false;
  }
}

/** Refused requests changed nothing. Any other answer may follow a change, even a half-finished one. */
const REFUSED = new Set([401, 403, 405]);

/** Wraps an admin function that changes what the shop shows. */
export function refreshesCatalogue(handler) {
  return async (event, context) => {
    const response = await handler(event, context);
    if (event.httpMethod !== "OPTIONS" && !REFUSED.has(response.statusCode)) await clearCatalogueCache(context);
    return response;
  };
}
