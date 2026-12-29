import { getAccessToken } from "@/lib/auth-session";
import { localStore } from "@/lib/storage";

export type OrderStatus = "pending" | "confirmed" | "processing" | "shipped" | "completed" | "cancelled";

export type UserOrderRow = {
  id: string;
  order_code: string;
  order_type: "quote" | "product";
  status: OrderStatus;
  customer_name: string;
  customer_email: string;
  totals: { total?: number; currency?: string } | null;
  created_at: string;
};

export const CUSTOMER_CANCELLABLE_STATUSES: OrderStatus[] = ["pending"];

const GUEST_TOKEN_KEY = "guest_order_token";

export async function createOrderRecord(payload: Record<string, unknown>) {
  const token = await getAccessToken();
  const guestToken = getOrCreateGuestToken();

  const response = await fetch("/api/orders-create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ ...payload, guestToken }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Order create failed (${response.status})`);
  }
  // Signing in from another tab may have used up and removed this key while the order was being sent.
  if (!token) localStore.setItem(GUEST_TOKEN_KEY, guestToken);
  return data;
}

export async function listMyOrders(): Promise<UserOrderRow[]> {
  const token = await getAccessToken();
  if (!token) return [];

  const response = await fetch("/api/orders-list", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Failed to fetch orders (${response.status})`);
  return (data?.orders || []) as UserOrderRow[];
}

export async function claimGuestOrders() {
  const guestToken = localStore.getItem(GUEST_TOKEN_KEY);
  if (!guestToken) return { updated: 0 };

  const token = await getAccessToken();
  if (!token) return { updated: 0 };

  const response = await fetch("/api/orders-claim-guest", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ guestToken }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Failed to claim guest orders (${response.status})`);
  }

  // Every order with this key now belongs to the account, or there were none. Either way it's used
  // up, so don't ask again on each page load. The next guest order makes a new one.
  localStore.removeItem(GUEST_TOKEN_KEY);

  return { updated: Number(data?.updated || 0) };
}

export async function cancelMyOrder(orderId: string, reason?: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");

  const response = await fetch("/api/orders-cancel", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, reason: reason || null }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Failed to cancel order (${response.status})`);
  }

  return data;
}

export async function listAdminOrders() {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");

  const response = await fetch("/api/admin-orders-list", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Failed to load admin orders (${response.status})`);
  return data?.orders || [];
}

export async function updateAdminOrderStatus(orderId: string, status: OrderStatus, adminNotes?: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");

  const response = await fetch("/api/admin-orders-update", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, status, adminNotes }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Failed to update status (${response.status})`);
  return data;
}

export async function deleteAdminOrder(orderId: string) {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");

  const response = await fetch(`/api/admin-orders-delete?id=${orderId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Failed to delete order (${response.status})`);
  return data;
}

export async function deleteAllAdminOrders() {
  const token = await getAccessToken();
  if (!token) throw new Error("Not authenticated");

  const response = await fetch("/api/admin-orders-delete?all=true", {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Failed to delete all orders (${response.status})`);
  return data;
}

function getOrCreateGuestToken() {
  const existing = localStore.getItem(GUEST_TOKEN_KEY);
  if (existing) return existing;
  // Whoever holds this token can claim the guest's orders, so it must be unguessable.
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  localStore.setItem(GUEST_TOKEN_KEY, token);
  return token;
}
