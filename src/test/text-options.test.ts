import { describe, expect, it } from "vitest";
import { LIMITS, checkOptionText, normalizeRequestedItems, priceProductOrder } from "../../api/_lib/order-pricing.js";
import { buildAdminOrderHtml } from "../../api/_lib/order-email.js";
import { liveOptions, optionForOrder, optionTextProblem, optionsBlockedReason, selectedOptions } from "@/lib/catalog-format";
import type { ProductOptionGroup } from "@/lib/brand-catalog";

const KEYCHAIN = "11111111-1111-4111-8111-111111111111";
const NAME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VALUE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TOO_LONG = "a".repeat(LIMITS.optionText + 1);
const BAD = ["<b>Ali</b>", "Ali\nOmar", "\u202eilA", "Ali\u200b", "😀", "--"];

const catalogue = {
  [KEYCHAIN]: { id: KEYCHAIN, brand: "printique", name: "Keychain", base_price: 60, discount_enabled: false, discount_price: null, is_published: true, is_bundle: false },
};
const optionsByProduct = { [KEYCHAIN]: [{ id: NAME, name: "Name", display_type: "text", is_required: true, values: [] }] };

function order(options: unknown) {
  const req = normalizeRequestedItems({ items: [{ productId: KEYCHAIN, qty: 1, options }] });
  if (req.error) return { error: req.error };
  return priceProductOrder(req.value!, catalogue, {}, { optionsByProduct });
}

describe("typed text options on the server", () => {
  it.each(["Seif", "سيف", "مُحَمَّد", "Omar 2", "O'Neil"])("saves %s with the order at the normal price", (name) => {
    const item = order([{ groupId: NAME, text: `  ${name} ` }]).value!.items[0];
    expect(item.options).toEqual([{ groupId: NAME, group: "Name", valueId: null, value: name.normalize("NFC"), priceDelta: 0 }]);
    expect(item.unitPrice).toBe(60);
  });

  it("requires the text", () => {
    for (const options of [undefined, [], [{ groupId: NAME, text: "   " }]]) expect(order(options).error).toMatch(/enter name/i);
  });

  it("rejects text that is too long, unprintable or not text", () => {
    expect(order([{ groupId: NAME, text: TOO_LONG }]).error).toMatch(/at most/);
    for (const text of BAD) expect(order([{ groupId: NAME, text }]).error).toMatch(/can only use/);
    expect(order([{ groupId: NAME, valueId: VALUE }]).error).toMatch(/changed/);
    expect(order([{ groupId: NAME, text: { a: 1 } }]).error).toMatch(/invalid options/);
  });

  it("shows the name in the order email", () => {
    const { items, totals } = order([{ groupId: NAME, text: "سيف" }]).value!;
    const html = buildAdminOrderHtml({ orderCode: "PO-1", customer: { name: "A", email: "a@b.co" }, items, totals, shipping: { method: "pickup", provider: "Pickup" }, payment: { method: "cod" } });
    expect(html).toContain("سيف");
  });
});

describe("typed text options in the shop", () => {
  const group: ProductOptionGroup = { id: NAME, name: "Name", displayType: "text", isRequired: true, maxLength: LIMITS.optionText, values: [] };
  const product = { optionGroups: [group] };

  it("blocks the cart until there is a valid name", () => {
    expect(optionsBlockedReason(product, {})).toBe("Enter name");
    expect(optionsBlockedReason(product, { [NAME]: "<b>" })).toMatch(/can only use/);
    expect(optionsBlockedReason(product, { [NAME]: "سيف" })).toBe("");
  });

  it("keeps the name from cart to checkout", () => {
    const saved = JSON.parse(JSON.stringify(selectedOptions(product, { [NAME]: " سيف " })));
    expect(liveOptions(product, saved).map(optionForOrder)).toEqual([{ groupId: NAME, text: "سيف" }]);
  });

  it("agrees with the server on what is allowed", () => {
    for (const text of ["", "Seif", "مُحَمَّد", TOO_LONG, ...BAD]) {
      expect(Boolean(optionTextProblem(group, text)), text).toBe(Boolean(checkOptionText(text, "Name").error));
    }
  });
});
