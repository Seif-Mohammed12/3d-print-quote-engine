import type { OrderStatus } from "@/lib/orders-api";
import { NON_REFUNDABLE, paymentMethodInText } from "../../shared/order-deposit.js";

export type TrackedOrder = {
  code: string;
  type: "product" | "quote";
  status: OrderStatus;
  placedAt: string;
  reached: Partial<Record<OrderStatus, string>>;
  items: Array<{ name: string; qty: number; primaryColor: string | null; secondaryColor: string | null }>;
  delivery: "pickup" | "aramex" | null;
  paymentMethod: string | null;
  total: number | null;
  shipping: number | null;
  deposit: { amount: number; balance: number } | null;
};

export async function trackOrder(orderCode: string, email: string): Promise<TrackedOrder> {
  let res: Response;
  try {
    res = await fetch("/api/orders-track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderCode, email }),
    });
  } catch {
    throw new Error("We couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.order) throw new Error(data?.error || "Order tracking isn't working right now. Message us on WhatsApp.");
  return data.order;
}

/** The stages a customer sees, in order. */
export const TRACK_STAGES: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "completed"];

export function stageLabel(status: OrderStatus, order: Pick<TrackedOrder, "delivery">) {
  const labels: Record<OrderStatus, string> = {
    pending: "Order received",
    confirmed: "Confirmed",
    processing: "Printing",
    shipped: order.delivery === "pickup" ? "Ready for pickup" : "Shipped",
    completed: "Completed",
    cancelled: "Cancelled",
  };
  return labels[status] || status;
}

/** What happens next, and what the customer has to do. */
export function nextStep(order: TrackedOrder): string {
  const { deposit, delivery } = order;
  const pickup = delivery === "pickup";
  const rest = deposit?.balance
    ? pickup
      ? ` The other ${deposit.balance} EGP is due at pickup.`
      : ` The other ${deposit.balance} EGP, plus delivery, is due before we ship.`
    : "";
  switch (order.status) {
    case "pending":
      return deposit
        ? `Pay the ${deposit.amount} EGP deposit (${NON_REFUNDABLE}) by ${paymentMethodInText(order.paymentMethod)} and send us the screenshot on WhatsApp. The payment details are in your order email. Already sent it? We'll confirm your order once we've checked it.`
        : "We're checking your order and will contact you to confirm it.";
    case "confirmed":
      return `Your order is confirmed. Printing is next.${rest}`;
    case "processing":
      return `We're printing your order.${rest}`;
    case "shipped":
      return pickup ? `Your order is ready. Message us to arrange pickup.${rest}` : "Your order has left the studio.";
    case "completed":
      return "Your order is complete. Thank you.";
    case "cancelled":
      return "This order was cancelled. If you didn't expect that, or have a question about a payment, message us.";
    default:
      return "Message us on WhatsApp for the latest on your order.";
  }
}
