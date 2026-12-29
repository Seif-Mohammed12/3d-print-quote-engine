import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatWidget from "@/components/chat/ChatWidget";
import { historyFor, isChatEnabled, isChatHiddenOn, textDirection } from "@/lib/chat";

const fetchMock = vi.fn();
const respondWith = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });

const onDisabled = vi.fn();
function openChat() {
  render(
    <MemoryRouter>
      <ChatWidget hidden={false} onDisabled={onDisabled} />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button", { name: /chat with layla/i }));
}
function say(text: string) {
  fireEvent.change(screen.getByLabelText("Your message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

beforeEach(() => {
  fetchMock.mockReset();
  onDisabled.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("chat widget", () => {
  it("says she is an AI, moves focus in, and closes on Escape", () => {
    openChat();
    expect(screen.getByRole("dialog", { name: "Layla, AI assistant" })).toBeInTheDocument();
    expect(screen.getByText("AI assistant. It can make mistakes. Please don't share personal details here.")).toBeInTheDocument();
    expect(screen.getByLabelText("Your message")).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText("Your message"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /chat with layla/i })).toHaveFocus();
  });

  it("shows the reply, linked product cards and the WhatsApp button", async () => {
    respondWith(200, { reply: "Try <b>this</b>", products: [{ slug: "reel", name: "Reel", price: 150, image: null }], handoff: "Hi, I'd like 2" });
    openChat();
    fireEvent.click(screen.getByRole("button", { name: "A gift under 300 EGP" }));
    expect(await screen.findByText("Try <b>this</b>")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Reel.*150 EGP/ })).toHaveAttribute("href", "/products/reel");
    expect(screen.getByRole("link", { name: "Continue on WhatsApp" })).toHaveAttribute("href", "https://wa.me/201099228486?text=Hi%2C%20I'd%20like%202");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ message: "A gift under 300 EGP", history: [] });
  });

  it("shows the failure message with WhatsApp and keeps it out of the history", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    openChat();
    say("hello");
    expect(await screen.findByText("I can't answer right now. Message us on WhatsApp and we'll help.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Message us on WhatsApp" })).toBeInTheDocument();
    respondWith(200, { reply: "Back", products: [], handoff: null });
    say("again");
    await screen.findByText("Back");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).history).toEqual([{ role: "user", content: "hello" }]);
  });

  it("hides itself when the server says the assistant is off", async () => {
    respondWith(503, { code: "DISABLED", error: "x" });
    openChat();
    say("hello");
    await waitFor(() => expect(onDisabled).toHaveBeenCalled());
  });

  it("starts over", async () => {
    respondWith(200, { reply: "First answer", products: [], handoff: null });
    openChat();
    say("hello");
    await screen.findByText("First answer");
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.queryByText("First answer")).toBeNull();
    expect(screen.getByRole("button", { name: "Something for my desk" })).toBeInTheDocument();
  });

  it("reads Arabic right to left, even when it opens with the shop's name", () => {
    expect(textDirection("3D Print It بيطبع حاجات كتير على حسب الطلب")).toBe("rtl");
    expect(textDirection("3ayez stand lel mobile")).toBe("ltr");
  });

  it("is hidden on admin, cart and checkout pages only", () => {
    for (const path of ["/admin", "/admin/orders", "/checkout", "/product-checkout", "/product-cart"]) expect(isChatHiddenOn(path)).toBe(true);
    for (const path of ["/", "/products/reel", "/contact", "/administer"]) expect(isChatHiddenOn(path)).toBe(false);
  });

  it("sends ten messages of history at most, and stays off when the check fails", async () => {
    expect(historyFor(Array.from({ length: 12 }, (_, id) => ({ id, role: "user" as const, content: `${id}` })))).toHaveLength(10);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await isChatEnabled()).toBe(false);
  });
});
