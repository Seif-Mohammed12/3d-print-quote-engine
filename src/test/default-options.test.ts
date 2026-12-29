import { describe, expect, it } from "vitest";
import type { ProductOptionGroup } from "@/lib/brand-catalog";
import { defaultOptionSelection, optionsBlockedReason } from "@/lib/catalog-format";

const group = (over: Partial<ProductOptionGroup>): ProductOptionGroup => ({
  id: "g",
  name: "AirPods and charger",
  displayType: "dropdown",
  isRequired: true,
  values: [{ id: "v1", label: "First", swatchHex: null, priceDelta: 0, isAvailable: true }],
  ...over,
});

describe("starting choices", () => {
  it("makes the customer pick from a required dropdown before ordering", () => {
    const product = { optionGroups: [group({})] };
    const start = defaultOptionSelection(product);
    expect(start).toEqual({ g: "" });
    expect(optionsBlockedReason(product, start)).toBe("Choose AirPods and charger");
    expect(optionsBlockedReason(product, { g: "v1" })).toBe("");
  });

  it("still starts required buttons on the first value", () => {
    const product = { optionGroups: [group({ displayType: "buttons", name: "Armrest Size" })] };
    expect(defaultOptionSelection(product)).toEqual({ g: "v1" });
    expect(optionsBlockedReason(product, {})).toBe("Choose armrest size");
  });
});
