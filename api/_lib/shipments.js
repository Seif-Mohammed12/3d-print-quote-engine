// Booking an order with Bosta. The rule everything here serves: one order, one live booking.
// The row in order_shipments is claimed before Bosta is asked, so a second press, a second tab or
// a dropped connection finds the row and stops.
import { json } from "./http.js";
import { isMissingSchema, setupRequired } from "./schema.js";
import { findGovernorate } from "../../shared/bosta.js";
import { stateLabel } from "./bosta-tracking.js";
import { PARCEL_SIZES } from "../../shared/parcel-sizes.js";

export const SHIPMENTS_MIGRATION = "supabase/migrations/20270101_order_shipments.sql";
/** The deposit has arrived, and the order hasn't gone out. */
export const BOOKABLE_STATUSES = ["confirmed", "processing"];
/** No function runs this long, so a booking still waiting after it was cut off. */
const STUCK_AFTER_MS = 60_000;
const UNIQUE_VIOLATION = "23505";

const clean = (v, max) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** 01XXXXXXXXX from however an Egyptian mobile number was typed, or null. */
export function egyptianMobile(value) {
  const digits = String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, "")
    .replace(/^(00)?20(?=0?1)/, "")
    .replace(/^1/, "01");
  return /^01[0125]\d{8}$/.test(digits) ? digits : null;
}

/** What the admin may see of a row, or null when there is nothing booked. */
export function publicShipment(row, now = Date.now()) {
  if (!row || row.state === "cleared") return null;
  const stuck = row.state === "booking" && now - Date.parse(row.updated_at) > STUCK_AFTER_MS;
  return {
    state: stuck ? "unsure" : row.state,
    reference: row.reference,
    trackingNumber: row.tracking_number,
    size: row.parcel_size,
    district: row.district_name,
    error: row.last_error,
    bookedAt: row.booked_at,
    progress: stateLabel(row.bosta_state),
    progressAt: row.bosta_state_at ?? null,
    problem: row.problem_reason ?? null,
    tries: row.attempts_made ?? null,
  };
}

/** The request Bosta gets. The customer has paid the studio already, so there is nothing to collect. */
export function deliveryRequest({ order, reference, size, district, city, phone, line1, line2 }) {
  const items = order.order_items || [];
  const name = clean(order.customer_name, 100);
  const [firstName, ...rest] = name.split(" ");
  const value = Number(order.totals?.subtotal);
  return {
    type: 10,
    specs: {
      packageType: "Parcel",
      size,
      packageDetails: {
        itemsCount: items.reduce((n, it) => n + Number(it.qty || 1), 0) || 1,
        description: clean(items.map((it) => `${it.qty} x ${it.name}`).join(", "), 200) || "3D printed items",
      },
    },
    ...(value > 0 ? { goodsInfo: { amount: value } } : {}),
    cod: 0,
    // Bosta can ask customers for a deposit of its own. Ours have paid.
    escrowInfo: { isExcluded: true },
    allowToOpenPackage: false,
    dropOffAddress: { city, districtId: district.id, firstLine: line1, ...(line2 ? { secondLine: line2 } : {}) },
    businessReference: reference,
    uniqueBusinessReference: reference,
    receiver: { firstName, lastName: rest.join(" ") || firstName, fullName: name, phone },
  };
}

const conflict = (error, row) => json(409, { code: "SHIPMENT_CHANGED", error, shipment: publicShipment(row) });

/** The order's row, or null. Throws when the table can't be read. */
export async function readShipment(db, orderId) {
  const { data, error } = await db.from("order_shipments").select("*").eq("order_id", orderId).maybeSingle();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

/** Booked parcels Bosta reports trouble with, on orders that are still open. */
export async function shipmentProblems(db) {
  const { data, error } = await db
    .from("order_shipments")
    .select("order_id, problem_reason, bosta_state, bosta_state_at, orders!inner(status)")
    .eq("state", "booked")
    .not("problem_reason", "is", null)
    .in("orders.status", ["confirmed", "processing", "shipped"])
    .order("bosta_state_at", { ascending: true })
    .limit(100);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return (data || []).map((r) => ({ orderId: r.order_id, problem: r.problem_reason, progress: stateLabel(r.bosta_state), at: r.bosta_state_at }));
}

export function shipmentError(err) {
  if (isMissingSchema(err)) return setupRequired("Bosta booking", SHIPMENTS_MIGRATION);
  console.error("order shipment failed:", err?.message);
  return json(500, { error: "Something went wrong on our side. Reload the order before you try again." });
}

/** Changes the row only if it is still as we read it. Null when it isn't. */
async function moveRow(db, row, patch) {
  const { data, error } = await db
    .from("order_shipments")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("order_id", row.order_id)
    .eq("state", row.state)
    .eq("attempt", row.attempt)
    .select("*")
    .maybeSingle();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

/** A new booking starts without the old one's news. */
const NO_PROGRESS = { bosta_state: null, bosta_state_at: null, problem_code: null, problem_reason: null, attempts_made: null };

async function claim(db, order, fields) {
  const existing = await readShipment(db, order.id);
  const start = { ...fields, state: "booking", last_error: null, tracking_number: null, bosta_id: null, booked_at: null, ...NO_PROGRESS };
  if (!existing) {
    const { data, error } = await db
      .from("order_shipments")
      .insert({ ...start, order_id: order.id, attempt: 1, reference: order.order_code })
      .select("*")
      .maybeSingle();
    if (error?.code === UNIQUE_VIOLATION) return null;
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  }
  if (existing.state !== "failed" && existing.state !== "cleared") return null;
  // A refused booking keeps its reference. A cancelled one is still in Bosta, so it needs a new one.
  const attempt = existing.state === "cleared" ? existing.attempt + 1 : existing.attempt;
  return moveRow(db, existing, { ...start, attempt, reference: attempt > 1 ? `${order.order_code}-${attempt}` : order.order_code });
}

export async function bookShipment({ db, bosta, key, body, order, userId }) {
  if (order.order_type !== "product" || order.shipping?.method !== "bosta") return json(400, { error: "This order isn't for Bosta delivery." });
  if (!BOOKABLE_STATUSES.includes(order.status)) {
    return json(409, { error: "Only a confirmed or processing order can be booked. Reload the order and check its status." });
  }
  if (body.paidInFull !== true) return json(400, { error: "Tick that the customer has paid in full first." });
  if (!PARCEL_SIZES.some((s) => s.id === body.size)) return json(400, { error: "Choose the parcel size." });
  const phone = egyptianMobile(body.phone);
  if (!phone) return json(400, { error: "Bosta needs an Egyptian mobile number, like 01012345678." });
  const line1 = clean(body.line1, 300);
  const line2 = clean(body.line2, 300);
  if (line1.length <= 5) return json(400, { error: "Bosta needs a fuller address: the street and the building." });

  const governorate = findGovernorate(order.shipping.address?.governorate);
  if (!governorate) return json(400, { error: "Bosta doesn't know this order's governorate. Book it in Bosta's dashboard." });
  let district;
  try {
    district = (await bosta.bostaDistricts(governorate.bosta)).find((d) => d.id === body.districtId);
  } catch (err) {
    return json(502, { error: err.message });
  }
  if (!district) return json(400, { error: "Choose the district from the list." });

  const row = await claim(db, order, {
    parcel_size: body.size,
    district_id: district.id,
    district_name: district.name,
    booked_by: userId || null,
  });
  if (!row) return conflict("This order is already booked, or being booked right now.", await readShipment(db, order.id));

  const request = deliveryRequest({ order, reference: row.reference, size: body.size, district, city: governorate.bosta, phone, line1, line2 });
  return settle(db, row, await bosta.createDelivery(key, request));
}

/** Records what Bosta said. If saving fails the row still says "booking", so nobody can book twice. */
async function settle(db, row, result) {
  const patch =
    result.outcome === "booked"
      ? { state: "booked", tracking_number: result.tracking, bosta_id: result.id, booked_at: new Date().toISOString(), last_error: null }
      : result.outcome === "refused"
        ? { state: "failed", last_error: result.message }
        : { state: "unsure", last_error: null };
  const saved = await moveRow(db, row, patch);
  if (!saved) return conflict("This booking changed a moment ago. Check it below.", await readShipment(db, row.order_id));
  return json(200, { shipment: publicShipment(saved) });
}

const waiting = (row) => publicShipment(row)?.state;

/** After a booking with no answer: asks Bosta whether it exists. */
export async function checkShipment({ db, bosta, key, orderId }) {
  const row = await readShipment(db, orderId);
  if (waiting(row) !== "unsure") return conflict("There's nothing to check on this order.", row);
  const found = await bosta.findDelivery(key, row.reference);
  if (found.outcome === "booked") return settle(db, row, found);
  if (found.outcome === "none") return settle(db, row, { outcome: "refused", message: "Bosta has no booking for this order, so you can book it again." });
  return json(502, { error: found.message || `Bosta couldn't tell us. Search for ${row.reference} in Bosta's dashboard.` });
}

/** The studio cancelled it in Bosta's dashboard, so the order can be booked again. */
export async function clearShipment({ db, body, orderId }) {
  if (body.cancelledInBosta !== true) return json(400, { error: "Cancel it in Bosta's dashboard first, then tick the box." });
  const row = await readShipment(db, orderId);
  if (!["booked", "unsure"].includes(waiting(row))) return conflict("There's no booking to remove.", row);
  // A tracking number typed or seen elsewhere means the page was out of date.
  if ((body.trackingNumber ?? null) !== row.tracking_number) return conflict("This booking changed a moment ago. Check it below.", row);
  const saved = await moveRow(db, row, { state: "cleared", tracking_number: null, bosta_id: null, booked_at: null, last_error: null, ...NO_PROGRESS });
  if (!saved) return conflict("This booking changed a moment ago. Check it below.", await readShipment(db, orderId));
  return json(200, { shipment: null });
}

export async function shipmentLabel({ db, bosta, key, body, orderId }) {
  const row = await readShipment(db, orderId);
  if (row?.state !== "booked") return conflict("Book this order first.", row);
  const label = await bosta.fetchLabel(key, row.tracking_number, body.paper === "A6" ? "A6" : "A4");
  return label.pdf ? json(200, { pdf: label.pdf }) : json(502, { error: label.error });
}
