import { fireEvent, render } from "@testing-library/react";
import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { photoSrcSet, resizedPhoto } from "@/lib/photo-url";

const ours = "https://yabagxxvhxwxciatiiud.supabase.co/storage/v1/object/public/product-images/p1/1-dock photo.png";

describe("resized photos", () => {
  it("asks for a smaller copy of our own photos only", () => {
    expect(resizedPhoto(ours, 480, true)).toBe(`/.netlify/images?url=${encodeURIComponent(ours)}&w=480&fm=webp`);
    expect(photoSrcSet(ours, true)?.split(", ")).toHaveLength(5);
    for (const other of ["/images/hero.webp", "https://example.com/a.png"]) {
      expect(resizedPhoto(other, 480, true)).toBe(other);
      expect(photoSrcSet(other, true)).toBeUndefined();
    }
  });

  it("matches the address allowed in netlify.toml", () => {
    const rule = /remote_images = \['(.+)'\]/.exec(fs.readFileSync("netlify.toml", "utf8"))?.[1] as string;
    expect(new RegExp(rule).test(ours)).toBe(true);
    expect(new RegExp(rule).test("https://example.com/a.png")).toBe(false);
  });

  it("falls back to the original when a resized copy fails", async () => {
    vi.resetModules();
    vi.doMock("@/lib/photo-url", () => ({ resizedPhoto: () => "/small", photoSrcSet: () => "/small 480w" }));
    const { default: ProductPhoto } = await import("@/components/catalog/ProductPhoto");
    const { container } = render(<ProductPhoto src={ours} alt="Dock" />);
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("srcset")).toBe("/small 480w");
    fireEvent.error(img);
    expect(img.getAttribute("srcset")).toBeNull();
    expect(img.getAttribute("src")).toBe(ours);
  });
});
