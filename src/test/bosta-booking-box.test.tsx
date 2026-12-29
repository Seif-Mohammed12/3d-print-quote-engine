import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import BostaShipment from "@/components/admin/orders/BostaShipment";
import type { AdminOrder } from "@/lib/admin/orders";
import type { Shipment } from "@/lib/admin/shipments";

vi.mock("@/lib/auth-session", () => ({ getAccessToken: async () => "token" }));

const ORDER = {
  id: "o1",
  order_code: "PO-1",
  order_type: "product",
  status: "confirmed",
  customer_name: "Mona",
  customer_phone: "01012345678",
  shipping: { method: "bosta", address: { line1: "12 Test Street", city: "New Cairo", governorate: "Cairo" } },
} as AdminOrder;
const DISTRICTS = [
  { id: "d1", name: "First Settlement", ar: "التجمع الاول", area: "New Cairo" },
  { id: "d2", name: "Zamalek", ar: "الزمالك", area: "Zamalek" },
];
const BOOKED: Shipment = { state: "booked", reference: "PO-1", trackingNumber: "5108002", size: "SMALL", district: "First Settlement", error: null, bookedAt: null, progress: null, progressAt: null, problem: null, tries: null };

function show({ shipment = null as Shipment | null, configured = true, order = ORDER, canWrite = true, answer = {} as object, status = 200 } = {}) {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    let body: object = { configured, shipment };
    let code = 200;
    if (init?.method === "POST") {
      sent.push(JSON.parse(String(init.body)));
      body = answer;
      code = status;
    } else if (url.includes("districts=1")) body = { districts: DISTRICTS };
    return new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BostaShipment order={order} canWrite={canWrite} />
    </QueryClientProvider>
  );
  return sent;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Bosta box on an order", () => {
  it("sends the booking and then shows the tracking number", async () => {
    const sent = show({ answer: { shipment: BOOKED } });
    fireEvent.click(await screen.findByRole("button", { name: /Book with Bosta…/ }));
    // The customer's area has one district, so it is already chosen.
    expect(await screen.findByLabelText("District in New Cairo")).toHaveValue("d1");
    expect(screen.getByLabelText(/paid in full/)).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Packed parcel"), { target: { value: "SMALL" } });
    fireEvent.click(screen.getByLabelText(/paid in full/));
    const button = screen.getByRole("button", { name: "Book with Bosta" });
    fireEvent.click(button);
    expect(await screen.findByText("5108002")).toBeInTheDocument();
    expect(sent).toEqual([{ orderId: "o1", action: "book", districtId: "d1", size: "SMALL", phone: "01012345678", line1: "12 Test Street", line2: "", paidInFull: true }]);
    expect(screen.queryByRole("button", { name: /Book with Bosta/ })).toBeNull();
  });

  it("can choose from the whole governorate", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Book with Bosta…/ }));
    fireEvent.click(await screen.findByLabelText("Show all of Cairo"));
    expect(screen.getByRole("option", { name: "Zamalek · الزمالك" })).toBeInTheDocument();
  });

  it("offers a check, not a new booking, when Bosta didn't answer", async () => {
    const sent = show({ shipment: { ...BOOKED, state: "unsure", trackingNumber: null }, answer: { shipment: BOOKED } });
    fireEvent.click(await screen.findByRole("button", { name: "Check with Bosta" }));
    expect(await screen.findByText("5108002")).toBeInTheDocument();
    expect(sent).toEqual([{ orderId: "o1", action: "check" }]);
  });

  it("removes a booking only after the tick", async () => {
    const sent = show({ shipment: BOOKED, answer: { shipment: null } });
    const remove = await screen.findByText("Remove the booking here");
    expect(remove).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/cancelled this booking/));
    fireEvent.click(remove);
    await waitFor(() => expect(sent).toEqual([{ orderId: "o1", action: "clear", trackingNumber: "5108002", cancelledInBosta: true }]));
  });

  it("warns when a cancelled order is still booked", async () => {
    show({ shipment: BOOKED, order: { ...ORDER, status: "cancelled" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("the booking isn't");
    expect(screen.queryByRole("button", { name: /label/ })).toBeNull();
  });

  it("shows Bosta's news and what needs the studio", async () => {
    show({ shipment: { ...BOOKED, progress: "Delivery problem", progressAt: "2026-12-30T10:00:00Z", problem: "Customer is not answering.", tries: 2 } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Needs you: Customer is not answering. Tries so far: 2.");
    expect(screen.getByText("Delivery problem")).toBeInTheDocument();
  });

  it.each([
    ["no key", { configured: false }, /BOSTA_API_KEY/],
    ["a pending order", { order: { ...ORDER, status: "pending" } as AdminOrder }, /once the order is confirmed/],
    ["a viewer", { canWrite: false }, /Not booked yet/],
  ])("offers no booking button with %s", async (_name, options, text) => {
    show(options);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
