// Supabase now and then fails to answer for a moment (restart, full connection pool, network).
// Reads are safe to repeat, so try again before showing the customer an error. Never use for writes.

const DATABASE_UNAVAILABLE = new Set(["PGRST000", "PGRST001", "PGRST002", "PGRST003"]);
// 0 is what supabase-js reports when the request itself failed.
const RETRYABLE_STATUS = new Set([0, 502, 503, 504, 520, 521, 522, 523, 524]);

export function isDatabaseUnavailable({ error, status } = {}) {
  if (!error) return false;
  return DATABASE_UNAVAILABLE.has(error.code) || RETRYABLE_STATUS.has(status);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs a read, repeating it after each delay while the database is unavailable. `makeQuery` builds a fresh query. */
export async function readWithRetry(makeQuery, delays = [200, 600]) {
  let result = await makeQuery();
  for (const ms of delays) {
    if (!isDatabaseUnavailable(result)) break;
    await wait(ms);
    result = await makeQuery();
  }
  return result;
}
