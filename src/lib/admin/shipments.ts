import { adminFetch, adminPost } from "@/lib/admin/api";
import type { ParcelSize } from "../../../shared/parcel-sizes.js";

export type Shipment = {
  /** booking: sent a moment ago. unsure: Bosta never answered. failed: Bosta said no. */
  state: "booking" | "unsure" | "booked" | "failed";
  reference: string;
  trackingNumber: string | null;
  size: ParcelSize;
  district: string;
  error: string | null;
  bookedAt: string | null;
  /** Bosta's latest news, in words. Null until its first update. */
  progress: string | null;
  progressAt: string | null;
  /** Why the studio has to look at it. */
  problem: string | null;
  tries: number | null;
};

export type District = { id: string; name: string; ar: string; area: string };

export type BookingForm = {
  districtId: string;
  size: ParcelSize | "";
  phone: string;
  line1: string;
  line2: string;
  paidInFull: boolean;
};

const PATH = "/api/admin-order-shipment";

export const fetchShipment = (orderId: string) =>
  adminFetch<{ configured: boolean; shipment: Shipment | null }>(`${PATH}?orderId=${encodeURIComponent(orderId)}`);

export type ShipmentProblem = { orderId: string; problem: string; progress: string | null; at: string | null };

export const fetchShipmentProblems = () => adminFetch<{ problems: ShipmentProblem[] }>(`${PATH}?problems=1`);

export const fetchDistricts = (orderId: string) =>
  adminFetch<{ districts: District[] }>(`${PATH}?orderId=${encodeURIComponent(orderId)}&districts=1`);

type Answer = { shipment: Shipment | null };

export const bookShipment = (orderId: string, form: BookingForm) => adminPost<Answer>(PATH, { orderId, action: "book", ...form });
export const checkShipment = (orderId: string) => adminPost<Answer>(PATH, { orderId, action: "check" });
export const clearShipment = (orderId: string, trackingNumber: string | null) =>
  adminPost<Answer>(PATH, { orderId, action: "clear", trackingNumber, cancelledInBosta: true });

/** Saves the label as a PDF. Opening it in a tab instead would be stopped as a pop-up. */
export async function downloadLabel(orderId: string, orderCode: string, paper: "A4" | "A6") {
  const { pdf } = await adminPost<{ pdf: string }>(PATH, { orderId, action: "label", paper });
  const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${orderCode}-label-${paper}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
