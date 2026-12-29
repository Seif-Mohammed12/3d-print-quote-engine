import { describe, expect, it } from "vitest";
import { imagesForColor, photoColourNote, startingColorId } from "./catalog-format";

const single = {
  images: ["black-1.jpg", "general.jpg", "red-1.jpg", "black-2.jpg"],
  imageColorIds: ["matte-black", null, "matte-red", "matte-black"],
  secondaryColors: [],
};

describe("imagesForColor", () => {
  it("shows the chosen colour's photos first, then general shots", () => {
    expect(imagesForColor(single, "matte-black")).toEqual(["black-1.jpg", "black-2.jpg", "general.jpg", "red-1.jpg"]);
    expect(imagesForColor(single, "matte-red")).toEqual(["red-1.jpg", "general.jpg", "black-1.jpg", "black-2.jpg"]);
  });

  it("starts with general shots for a colour without its own photos, and keeps the rest", () => {
    expect(imagesForColor(single, "matte-white")).toEqual(["general.jpg", "black-1.jpg", "red-1.jpg", "black-2.jpg"]);
  });

  it("shows every photo when a colour has none and there are no general shots", () => {
    const allTagged = { ...single, images: ["black.jpg", "red.jpg"], imageColorIds: ["matte-black", "matte-red"] };
    expect(imagesForColor(allTagged, "matte-white")).toEqual(["black.jpg", "red.jpg"]);
  });

  it("never switches photos on two-colour products", () => {
    const twoColour = { ...single, secondaryColors: [{ id: "matte-white", name: "Matte White", hex: "#fff" }] };
    expect(imagesForColor(twoColour, "matte-black")).toEqual(single.images);
  });

  it("keeps every photo when nothing is tagged or tags are missing", () => {
    expect(imagesForColor({ ...single, imageColorIds: undefined }, "matte-black")).toEqual(single.images);
    expect(imagesForColor({ ...single, imageColorIds: [null, null, null, null] }, "matte-black")).toEqual(single.images);
    expect(imagesForColor(single, undefined)).toEqual(single.images);
  });
});

describe("the note about the photo's colour", () => {
  const colour = (id: string, name: string, outOfStock = false) => ({ id, name, hex: "#000", outOfStock });
  const primaryColors = [colour("matte-black", "Matte Black"), colour("matte-red", "Matte Red"), colour("matte-navy", "Matte Navy Blue")];
  const product = { ...single, primaryColors };

  it("is silent only when the photo is known to show the chosen colour", () => {
    expect(photoColourNote(product, "red-1.jpg", "matte-red")).toBe("");
    expect(photoColourNote(product, "red-1.jpg", "matte-navy")).toBe("Photo shows Matte Red. Yours will be printed in Matte Navy Blue.");
    expect(photoColourNote(product, "general.jpg", "matte-red")).toBe("Photo may show another colour. Yours will be printed in Matte Red.");
    expect(photoColourNote({ ...product, imageColorIds: undefined }, "red-1.jpg", "matte-red")).toContain("may show");
    expect(photoColourNote(product, undefined, "matte-red")).toBe("");
  });

  it("names both colours on a two-colour product", () => {
    const two = { ...product, secondaryColors: [colour("matte-red", "Matte Red")] };
    expect(photoColourNote(two, "black-1.jpg", "matte-black", "matte-red")).toBe(
      "Photo may show another colour. Yours will be printed in Matte Black with a Matte Red accent."
    );
  });

  it("starts on the first photo's colour, unless it is untagged or out of stock", () => {
    const redFirst = { ...product, imageColorIds: ["matte-red", null, null, null] };
    expect(startingColorId(redFirst)).toBe("matte-red");
    expect(startingColorId({ ...redFirst, primaryColors: [primaryColors[0], colour("matte-red", "Matte Red", true)] })).toBe("matte-black");
    expect(startingColorId({ ...product, imageColorIds: [null, null, null, null] })).toBe("matte-black");
  });
});
