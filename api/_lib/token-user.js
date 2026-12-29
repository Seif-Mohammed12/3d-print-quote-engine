const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The user id written in a sign-in token, WITHOUT checking the token is real. Only for starting a
 * harmless lookup early, while Supabase checks the token. Never trust or return anything found with
 * it until the check has confirmed the same id.
 */
export function unverifiedUserId(token) {
  try {
    const sub = JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8")).sub;
    return UUID.test(sub) ? sub : null;
  } catch {
    return null;
  }
}
