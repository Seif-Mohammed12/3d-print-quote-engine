import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProductLink from "@/components/catalog/ProductLink";
import ProductPhoto from "@/components/catalog/ProductPhoto";
import PageProgress from "@/components/PageProgress";
import type { Product } from "@/lib/brand-catalog";
import { lazyPage, ProductDetailPage } from "@/lib/lazy-page";

const Page = () => <p>page</p>;
const product = { id: "p1", slug: "dock", name: "Dock", brand: "pforge", images: [], primaryColors: [], secondaryColors: [] } as unknown as Product;
const doc = document as unknown as { startViewTransition?: unknown };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete doc.startViewTransition;
});

describe("the line along the top", () => {
  it("shows while a page downloads, also when the download fails, and can be tried again", async () => {
    let finish!: (page: { default: typeof Page }) => void;
    let fail!: (error: Error) => void;
    const load = vi
      .fn()
      .mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const page = lazyPage(load);
    render(<PageProgress />);
    expect(screen.queryByRole("progressbar")).toBeNull();

    act(() => void page.preload().catch(() => {}));
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await act(async () => fail(new Error("offline")));
    expect(screen.queryByRole("progressbar")).toBeNull();

    act(() => void page.preload());
    act(() => void page.preload());
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => finish({ default: Page }));
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("product photos", () => {
  const photo = (container: HTMLElement) => container.querySelector("img[alt='Dock']") as HTMLImageElement;

  it("print in when they were slow, and only once", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const { container, unmount } = render(<ProductPhoto src="/slow.png" alt="Dock" />);
    expect(photo(container)).toHaveClass("opacity-0");
    now.mockReturnValue(900);
    fireEvent.load(photo(container));
    expect(photo(container)).not.toHaveClass("opacity-0");
    expect(container.querySelector(".print-in")).not.toBeNull();
    unmount();

    // Seen before: the copy already fetched stands in at once, without printing again.
    const again = render(<ProductPhoto src="/slow.png" alt="Dock" />).container;
    expect(again.querySelectorAll("img")).toHaveLength(2);
    now.mockReturnValue(5000);
    fireEvent.load(photo(again));
    expect(again.querySelectorAll("img")).toHaveLength(1);
    expect(again.querySelector(".print-in")).toBeNull();
  });

  it("just appear when they were quick, and show their description when broken", () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const quick = render(<ProductPhoto src="/quick.png" alt="Dock" />).container;
    fireEvent.load(photo(quick));
    expect(quick.querySelector(".print-in")).toBeNull();
    cleanup();
    const broken = render(<ProductPhoto src="/gone.png" alt="Dock" />).container;
    fireEvent.error(photo(broken));
    expect(photo(broken)).not.toHaveClass("opacity-0");
  });
});

describe("opening a product", () => {
  const open = () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ProductLink product={product}>Dock</ProductLink>} />
          <Route path="/products/:id" element={<p>product page</p>} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("link", { name: "Dock" }));
  };

  it("works in browsers without photo transitions", async () => {
    open();
    expect(await screen.findByText("product page")).toBeInTheDocument();
  });

  it("uses a transition where there is one, and cleans up after it", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
    vi.spyOn(ProductDetailPage, "preload").mockResolvedValue({ default: Page });
    const start = vi.fn((update: () => Promise<void>) => {
      const updated = update();
      return { ready: Promise.reject(new Error("skipped")), updateCallbackDone: updated, finished: updated };
    });
    doc.startViewTransition = start;
    open();
    expect(await screen.findByText("product page")).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.documentElement).not.toHaveClass("opening-product"), { timeout: 2000 });
  });

  it("still opens the page when its file can't be downloaded", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
    vi.spyOn(ProductDetailPage, "preload").mockRejectedValue(new Error("offline"));
    doc.startViewTransition = vi.fn();
    open();
    expect(await screen.findByText("product page")).toBeInTheDocument();
    expect(doc.startViewTransition).not.toHaveBeenCalled();
  });
});
