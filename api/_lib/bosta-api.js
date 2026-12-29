// Talks to Bosta. The key stays on the server and is never logged or sent to the browser.
// https://docs.bosta.co
const BASE = "https://app.bosta.co/api/v2";
const DISTRICTS_FOR_MS = 60 * 60 * 1000;

const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/**
 * One request. `answered` is false when we can't know what Bosta did with it (no answer, a server
 * error, or a reply that isn't what it documents), and a booking must then never be sent again
 * without checking first.
 */
async function call(path, { method = "GET", body, key, timeout = 8000 } = {}) {
  let res;
  let raw;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(key ? { Authorization: key } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      // Never follow a redirect with the key in the headers.
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
    });
    raw = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error("bosta: no answer", method, path.split("?")[0], err?.name);
    return { answered: false, ok: false, message: "" };
  }
  let data = null;
  try {
    data = JSON.parse(raw.toString("utf8"));
  } catch {
    // Labels can come back as a file.
  }
  const refused = (res.status >= 400 && res.status < 500 && ![408, 409].includes(res.status)) || (res.ok && data?.success === false);
  const ok = res.ok && data?.success !== false;
  if (!ok) console.error("bosta: refused", method, path.split("?")[0], res.status, data?.errorCode ?? "");
  return { answered: ok || refused, ok, status: res.status, message: text(data?.message).slice(0, 300), data, raw };
}

let districts = null;

/** Every district Bosta delivers to, by its name for the governorate. Needs no key. */
export async function bostaDistricts(governorate) {
  if (!districts || Date.now() - districts.at > DISTRICTS_FOR_MS) {
    const res = await call("/cities/getAllDistricts", { timeout: 6000 });
    const list = res.data?.data?.list || res.data?.data;
    if (!res.ok || !Array.isArray(list)) throw new Error("Bosta's list of districts didn't load. Try again in a minute.");
    districts = {
      at: Date.now(),
      byCity: new Map(
        list.map((city) => [
          text(city.cityName),
          (city.districts || [])
            .filter((d) => d.dropOffAvailability)
            .map((d) => ({ id: d.districtId, name: text(d.districtName), ar: text(d.districtOtherName), area: text(d.zoneName) }))
            .sort((a, b) => a.area.localeCompare(b.area, "en") || a.name.localeCompare(b.name, "en")),
        ])
      ),
    };
  }
  return districts.byCity.get(governorate) || [];
}

/** { tracking, id } from a delivery as Bosta describes it, or null. */
function deliveryIds(d) {
  const tracking = text(d?.trackingNumber);
  return /^\w{4,30}$/.test(tracking) ? { tracking, id: text(d._id).slice(0, 60) || null } : null;
}

/** { outcome: "booked", tracking, id } | { outcome: "refused", message } | { outcome: "unsure" } */
export async function createDelivery(key, payload) {
  const res = await call("/deliveries?apiVersion=1", { method: "POST", body: payload, key });
  if (res.ok) {
    const ids = deliveryIds(res.data?.data);
    return ids ? { outcome: "booked", ...ids } : { outcome: "unsure" };
  }
  if (!res.answered) return { outcome: "unsure" };
  return { outcome: "refused", message: refusal(res) };
}

function refusal(res) {
  if (res.status === 401 || res.status === 403) return "Bosta didn't accept the key. It needs Read/Write access, in Netlify as BOSTA_API_KEY.";
  return res.message || `Bosta refused it (${res.status}).`;
}

/** Looks a booking up by our reference: { outcome: "booked", ... } | { outcome: "none" } | { outcome: "unsure" } */
export async function findDelivery(key, reference) {
  const res = await call("/deliveries/search", { method: "POST", body: { businessReference: reference }, key });
  if (!res.ok) return { outcome: "unsure", message: res.answered ? refusal(res) : "" };
  const data = res.data?.data;
  const list = Array.isArray(data) ? data : data?.deliveries || data?.list || (data?.trackingNumber ? [data] : null);
  if (!Array.isArray(list)) return { outcome: "unsure" };
  const matches = list.filter((d) => text(d?.businessReference) === reference).map(deliveryIds).filter(Boolean);
  if (matches.length === 1) return { outcome: "booked", ...matches[0] };
  // Other people's bookings in the reply mean the search didn't do what we asked: don't trust it.
  return { outcome: list.length === 0 ? "none" : "unsure" };
}

const asPdf = (value) => {
  if (typeof value !== "string") return null;
  const base64 = value.replace(/^data:application\/pdf;base64,/, "").trim();
  return Buffer.from(base64.slice(0, 8), "base64").toString("latin1").startsWith("%PDF") ? base64 : null;
};

/** The label as a base64 PDF: { pdf } or { error }. */
export async function fetchLabel(key, tracking, paper) {
  const res = await call("/deliveries/mass-awb", {
    method: "POST",
    body: { trackingNumbers: tracking, requestedAwbType: paper, lang: "ar" },
    key,
  });
  if (!res.ok) return { error: res.answered ? refusal(res) : "Bosta didn't answer. Try again in a minute." };
  if (res.raw.subarray(0, 4).toString("latin1") === "%PDF") return { pdf: res.raw.toString("base64") };
  const d = res.data;
  const pdf = [d, d?.data, d?.data?.data, d?.data?.pdf, res.raw.toString("latin1")].map(asPdf).find(Boolean);
  return pdf ? { pdf } : { error: "Bosta didn't send a label. Print it from Bosta's dashboard." };
}
