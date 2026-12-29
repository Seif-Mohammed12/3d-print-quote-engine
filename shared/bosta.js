// Where Bosta delivers, and what it costs there. Used by checkout and by the server, so the price
// a customer sees is the price the server records.
import { BOSTA_GOVERNORATES } from "./bosta-areas.js";
import { deliveryPrice } from "./delivery.js";

export { BOSTA_GOVERNORATES };

const same = (a, b) => a.trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Finds a governorate by our name, Bosta's or the Arabic one, as an old address may have it. */
export function findGovernorate(name) {
  return BOSTA_GOVERNORATES.find((g) => same(g.name, name) || same(g.bosta, name) || same(g.ar, name)) || null;
}

export function findArea(governorate, name) {
  const area = governorate?.areas.find(([en]) => same(en, name)) || governorate?.areas.find(([, ar]) => same(ar, name));
  return area && String(name ?? "").trim() ? { name: area[0], ar: area[1], partial: area[2] === 1 } : null;
}

/**
 * The delivery for an address: { value: { governorate, area, cost, partial } } or { error }.
 * `cost` is 0 when the studio has to confirm it. `partial` means Bosta skips some places in the area.
 */
export function bostaDelivery(governorateName, areaName) {
  const governorate = findGovernorate(governorateName);
  if (!governorate) return { error: "Please choose your governorate from the list." };
  if (governorate.areas.length === 0) return { error: `Bosta doesn't deliver to ${governorate.name}. Choose pickup, or message us on WhatsApp.` };
  const area = findArea(governorate, areaName);
  if (!area) return { error: "Please choose your area from the list." };
  return { value: { governorate: governorate.name, area: area.name, cost: deliveryPrice(governorate.name) ?? 0, partial: area.partial } };
}
