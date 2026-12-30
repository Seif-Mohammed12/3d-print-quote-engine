import Layout from "@/components/Layout";
import { LineLoading, SleeveLoading } from "@/components/Loading";
import ProductPhoto from "@/components/catalog/ProductPhoto";
import Sleeve from "@/components/catalog/Sleeve";
import ColorPicker from "@/components/catalog/ColorPicker";
import OptionPicker from "@/components/catalog/OptionPicker";
import CatalogueRow from "@/components/catalog/CatalogueRow";
import { useProducts } from "@/hooks/use-brand-products";
import { useCart } from "@/lib/cart-context";
import type { ProductOrderDraft } from "@/lib/product-order";
import { cacheProducts } from "@/lib/runtime-product-cache";
import {
  catalogueNo,
  defaultOptionSelection,
  firstAvailableColorId,
  photoColourNote,
  startingColorId,
  formatEGP,
  hasDiscount,
  imagesForSelection,
  optionsBlockedReason,
  priceWithOptions,
  productCategoryLabel,
  selectedOptions,
  type OptionSelection,
} from "@/lib/catalog-format";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { sizeForCustomers } from "../../shared/product-sizes.js";
import { preOrderFor } from "../../shared/pre-order.js";
import { sessionStore } from "@/lib/storage";
import { DELIVERY_PRICE_RANGE } from "../../shared/delivery.js";

export default function ProductDetail() {
  const navigate = useNavigate();
  const { productId = "" } = useParams();
  const { addProductToCart, setCartOpen } = useCart();
  const { data: products, isPending } = useProducts();
  const product = useMemo(
    () => (products || []).find((entry) => entry.id === productId || entry.slug === productId) || null,
    [products, productId]
  );

  useEffect(() => {
    if (product?.brand) {
      cacheProducts(product.brand, [product]);
    }
  }, [product]);

  const [selectedPrimaryId, setSelectedPrimaryId] = useState("");
  const [selectedSecondaryId, setSelectedSecondaryId] = useState("");
  const [optionSelection, setOptionSelection] = useState<OptionSelection>({});
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [justAdded, setJustAdded] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (!product) return;
    // Keep a valid, in-stock choice; out-of-stock colours can't be picked.
    setSelectedPrimaryId((prev) =>
      prev && product.primaryColors.some((color) => color.id === prev && !color.outOfStock) ? prev : startingColorId(product)
    );
    setSelectedSecondaryId((prev) =>
      prev && product.secondaryColors.some((color) => color.id === prev && !color.outOfStock) ? prev : firstAvailableColorId(product.secondaryColors)
    );
    setOptionSelection((prev) => {
      const next = defaultOptionSelection(product);
      for (const g of product.optionGroups || []) {
        if (g.displayType === "text") {
          next[g.id] = prev[g.id] || "";
          continue;
        }
        const kept = g.values.find((v) => v.id === prev[g.id] && v.isAvailable);
        if (kept) next[g.id] = kept.id;
      }
      return next;
    });
  }, [product]);

  // Typed text is left out: it has no photos, and typing shouldn't move the gallery.
  const chosenValueIds = useMemo(() => {
    const typed = new Set((product?.optionGroups || []).filter((g) => g.displayType === "text").map((g) => g.id));
    return Object.entries(optionSelection)
      .filter(([groupId, valueId]) => valueId && !typed.has(groupId))
      .map(([, valueId]) => valueId);
  }, [product, optionSelection]);
  const chosenKey = chosenValueIds.join(",");

  // A new product or a new colour starts the gallery at its first photo.
  useEffect(() => {
    setActiveImageIdx(0);
  }, [productId, selectedPrimaryId, chosenKey]);

  // Room for the fixed phone buy bar at the end of the page
  useEffect(() => {
    document.documentElement.classList.add("has-buy-bar");
    return () => document.documentElement.classList.remove("has-buy-bar");
  }, []);

  useEffect(() => {
    if (product) document.title = `${product.name} · 3D Print It`;
    return () => {
      document.title = "3D Print It";
    };
  }, [product]);

  if (isPending && !product) {
    return (
      <Layout>
        <div className="frame grid min-h-screen content-start gap-6 pb-28 pt-12 md:grid-cols-12 md:gap-10" role="status">
          <span className="sr-only">Loading product</span>
          <div className="md:col-span-7">
            <SleeveLoading />
          </div>
          <div className="md:col-span-5">
            <LineLoading className="h-10 w-3/4 md:h-14" />
            <LineLoading className="mt-4 h-5 w-full" />
            <LineLoading className="mt-6 h-8 w-32" />
            <div className="mt-8 flex gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <LineLoading key={i} className="h-12 w-20" />
              ))}
            </div>
            <LineLoading className="mt-8 h-12 w-full" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!product) {
    const suggestions = (products || []).filter((p) => p.images.length > 0).slice(0, 3);
    return (
      <Layout>
        <section className="frame pb-20 pt-10 md:pb-28 md:pt-16">
          <h1 className="text-[40px] font-bold leading-[0.95] tracking-[-0.035em] md:text-[56px]">That one isn't on the shelf.</h1>
          <p className="mt-4 max-w-lg text-muted-foreground">
            The link may be old or the piece was retired. Here's what's printing now, or{" "}
            <a href="https://wa.me/201099228486" className="link-quiet text-foreground" rel="noopener">
              ask us on WhatsApp
            </a>{" "}
            and we'll find it.
          </p>
          {suggestions.length ? (
            <div className="ruled mt-10 border-y border-border">
              {suggestions.map((p) => (
                <CatalogueRow key={p.id} product={p} catalogueNo={catalogueNo(products, p.id)} />
              ))}
            </div>
          ) : null}
          <Link to="/products" className="btn-secondary mt-8">
            Back to the shop
          </Link>
        </section>
      </Layout>
    );
  }

  const images = imagesForSelection(product, selectedPrimaryId, chosenValueIds);
  const currentImage = images[activeImageIdx] || images[0];
  const options = selectedOptions(product, optionSelection);
  const price = priceWithOptions(product, options);
  const selectedPrimary = product.primaryColors.find((color) => color.id === selectedPrimaryId);
  const selectedSecondary = product.secondaryColors.find((color) => color.id === selectedSecondaryId);
  const hasSecondaryColors = product.secondaryColors.length > 0;
  const colourUnavailable =
    (product.primaryColors.length > 0 && (!selectedPrimary || Boolean(selectedPrimary.outOfStock))) ||
    (hasSecondaryColors && (!selectedSecondary || Boolean(selectedSecondary.outOfStock)));
  const blockedReason = colourUnavailable
    ? "This colour is out of stock right now"
    : optionsBlockedReason(product, optionSelection);
  const hasMultipleImages = images.length > 1;
  const colourNote = photoColourNote(product, currentImage, selectedPrimaryId, selectedSecondaryId);
  const preOrder = preOrderFor(product.slug);
  const size = sizeForCustomers(product.slug);
  const no = catalogueNo(products, product.id);
  const colourSummary = [selectedPrimary?.name, hasSecondaryColors ? selectedSecondary?.name : null, ...options.map((o) => o.valueLabel)]
    .filter(Boolean)
    .join(" / ");

  const step = (dir: 1 | -1) => setActiveImageIdx((prev) => (prev + dir + images.length) % images.length);

  const persistDraft = () => {
    const draft: ProductOrderDraft = {
      brand: product.brand || "pforge",
      productId: product.id,
      productName: product.name,
      isBundle: product.isBundle,
      bundleItems: product.bundleItems,
      primaryColorId: selectedPrimaryId,
      secondaryColorId: selectedSecondaryId,
      ledsEnabled: false,
      options,
      qty: 1,
    };
    sessionStore.setItem("productOrderDraft", JSON.stringify(draft));
  };

  const addToCart = () => {
    if (justAdded) return;
    if (blockedReason) {
      toast.error(blockedReason);
      return;
    }
    addProductToCart({
      brand: product.brand || "pforge",
      productId: product.id,
      productName: product.name,
      isBundle: product.isBundle,
      bundleItems: product.bundleItems,
      qty: 1,
      primaryColorId: selectedPrimaryId,
      secondaryColorId: selectedSecondaryId,
      primaryColorName: selectedPrimary?.name,
      secondaryColorName: selectedSecondary?.name,
      ledsEnabled: false,
      options,
      unitPrice: price,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
    toast.success(`Added ${product.name}`, {
      description: colourSummary,
      action: { label: "View cart", onClick: () => setCartOpen(true) },
    });
  };

  const buyNow = () => {
    if (blockedReason) {
      toast.error(blockedReason);
      return;
    }
    persistDraft();
    navigate("/product-checkout?mode=buy-now");
  };

  const description = product.description?.trim()
    ? product.description
        .split(/\n\n+/)
        .map((block) => block.trim())
        .filter(Boolean)
    : [];

  return (
    <Layout>
      <div className="frame flex h-12 items-center justify-between text-[15px]">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/products"))}
          className="inline-flex min-h-11 items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </button>
        <span className="text-muted-foreground">
          {productCategoryLabel(product)} · <span className="text-ink">{no}</span>
        </span>
      </div>

      <section className="frame grid gap-6 pb-28 md:grid-cols-12 md:gap-10 md:pb-24">
        {/* Gallery */}
        <div className="md:col-span-7">
          <div
            className="main-photo"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null || !hasMultipleImages) return;
              const dx = e.changedTouches[0].clientX - touchStartX.current;
              if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
              touchStartX.current = null;
            }}
          >
            <Sleeve
              src={currentImage}
              alt={`${product.name}, photo ${activeImageIdx + 1} of ${Math.max(images.length, 1)}`}
              catalogueNo={no}
              spineHex={selectedPrimary?.hex || "#2A2A2D"}
              spineLabel={selectedPrimary?.name}
              loading="eager"
              sizes="(min-width: 768px) 60vw, 100vw"
            >
              {hasMultipleImages ? (
                <div className="absolute bottom-3 right-3 flex items-center bg-background/90 text-sm">
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    className="inline-flex h-11 w-11 items-center justify-center hover:text-ink"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <span className="min-w-10 text-center" aria-live="polite">
                    {activeImageIdx + 1} / {images.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    className="inline-flex h-11 w-11 items-center justify-center hover:text-ink"
                    aria-label="Next photo"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              ) : null}
            </Sleeve>
          </div>
          {colourNote ? (
            <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
              {colourNote}
            </p>
          ) : null}

          {preOrder?.pictures ? <p className="mt-3 text-sm text-muted-foreground">{preOrder.pictures}</p> : null}

          {hasMultipleImages ? (
            <div className="mt-3 hidden gap-2 overflow-x-auto p-1 md:flex">
              {images.map((src, idx) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`Show photo ${idx + 1}`}
                  aria-current={idx === activeImageIdx}
                  className={`aspect-[4/3] w-24 flex-none overflow-hidden bg-black ${
                    idx === activeImageIdx ? "outline outline-2 outline-offset-2 outline-foreground" : "opacity-60 hover:opacity-100"
                  }`}
                >
                  <ProductPhoto src={src} alt="" sizes="96px" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Release notes and buy box */}
        <div className="md:col-span-5">
          <div className="md:sticky md:top-20">
            <h1 className="text-[40px] font-bold leading-[0.95] tracking-[-0.035em] md:text-[56px]">
              {product.name}
              {product.isBundle ? <span className="ml-3 align-middle text-base font-semibold tracking-normal text-ink">Bundle</span> : null}
            </h1>
            {product.short ? <p className="mt-3 text-muted-foreground">{product.short}</p> : null}

            <p className="mt-5">
              <span className="text-[28px] font-bold tracking-[-0.02em]">{formatEGP(price)}</span>
              {hasDiscount(product) && !options.some((o) => o.priceDelta) ? (
                <span className="ml-3 text-muted-foreground line-through">{formatEGP(product.basePrice)}</span>
              ) : null}
            </p>

            <div className="mt-6 space-y-6">
              {product.primaryColors.length ? (
                <ColorPicker
                  legend={hasSecondaryColors ? "Main colour" : "Colour"}
                  colors={product.primaryColors}
                  value={selectedPrimaryId}
                  onChange={setSelectedPrimaryId}
                />
              ) : null}
              {hasSecondaryColors ? (
                <ColorPicker
                  legend="Accent colour"
                  colors={product.secondaryColors}
                  value={selectedSecondaryId}
                  onChange={setSelectedSecondaryId}
                />
              ) : null}
              {(product.optionGroups || []).map((group) => (
                <OptionPicker
                  key={group.id}
                  group={group}
                  value={optionSelection[group.id] || ""}
                  onChange={(valueId) => setOptionSelection((prev) => ({ ...prev, [group.id]: valueId }))}
                  unavailableLabel={preOrder ? "Soon" : undefined}
                />
              ))}
            </div>
            {blockedReason ? (
              <p className="mt-4 text-sm text-ink" role="status">
                {blockedReason}.
              </p>
            ) : null}

            <div className="mt-6 hidden gap-2 md:grid md:grid-cols-[1fr_auto]">
              <button type="button" onClick={preOrder ? buyNow : addToCart} className="btn-primary">
                {preOrder ? `Pre-order · ${formatEGP(price)}` : justAdded ? "Added" : `Add to cart · ${formatEGP(price)}`}
              </button>
              <button type="button" onClick={preOrder ? addToCart : buyNow} className="btn-secondary">
                {!preOrder ? "Buy now" : justAdded ? "Added" : "Add to cart"}
              </button>
            </div>
            <button type="button" onClick={preOrder ? addToCart : buyNow} className="btn-secondary mt-4 w-full md:hidden">
              {!preOrder ? "Buy now" : justAdded ? "Added" : "Add to cart"}
            </button>

            {/* Terms of sale, right where the decision happens */}
            <dl className="ruled mt-8 border-y border-border text-[15px]">
              {size ? (
                <div className="grid grid-cols-[100px_1fr] gap-4 py-3">
                  <dt className="text-muted-foreground">Size and fit</dt>
                  <dd>{size}</dd>
                </div>
              ) : null}
              <div className="grid grid-cols-[100px_1fr] gap-4 py-3">
                <dt className="text-muted-foreground">{preOrder ? "Pre-order" : "Printed"}</dt>
                <dd>{preOrder ? preOrder.timing : "To order in PLA or PETG, in about 48 hours"}</dd>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-4 py-3">
                <dt className="text-muted-foreground">Pay</dt>
                <dd>
                  50% deposit (<strong>NON-REFUNDABLE</strong>), the rest before shipping or at pickup. InstaPay, Telda or mobile
                  wallet, no cash.
                </dd>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-4 py-3">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd>Bosta, {DELIVERY_PRICE_RANGE} for most areas, or free pickup in New Cairo</dd>
              </div>
              <div className="grid grid-cols-[100px_1fr] gap-4 py-3">
                <dt className="text-muted-foreground">Questions</dt>
                <dd>
                  <a href="https://wa.me/201099228486" className="link-quiet" rel="noopener">
                    WhatsApp us
                  </a>{" "}
                  about sizes, colours or a custom version
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Liner notes */}
        {description.length || (product.isBundle && product.bundleItems?.length) ? (
          <div className="grid gap-10 border-t border-border pt-10 md:col-span-12 md:mt-10 md:grid-cols-12 md:pt-14">
            {description.length ? (
              <div className="md:col-span-7">
                <h2 className="text-2xl font-bold tracking-[-0.02em]">About this piece</h2>
                <div className="mt-4 max-w-[65ch] space-y-4 text-[17px] leading-relaxed text-muted-foreground">
                  {description.map((block, index) => (
                    <p key={index} className="whitespace-pre-line">
                      {block}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
            {product.isBundle && product.bundleItems?.length ? (
              <div className="md:col-span-5">
                <h2 className="text-2xl font-bold tracking-[-0.02em]">In the bundle</h2>
                <ul className="ruled mt-4 border-y border-border">
                  {product.bundleItems.map((item) => (
                    <li key={`${item.productId}-${item.qty}`} className="flex items-center justify-between py-3">
                      <span>{item.name}</span>
                      <span className="text-muted-foreground">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Phone buy bar: price, choices and the main button in thumb reach */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="frame flex h-[72px] items-center gap-4">
          <div className="min-w-0">
            <p className="text-lg font-bold leading-tight">{formatEGP(price)}</p>
            <p className="truncate text-sm text-muted-foreground">{colourSummary || (product.primaryColors.length ? "Pick a colour" : "")}</p>
          </div>
          <button type="button" onClick={preOrder ? buyNow : addToCart} className="btn-primary min-h-12 flex-1">
            {preOrder ? "Pre-order" : justAdded ? "Added" : "Add to cart"}
          </button>
        </div>
      </div>
    </Layout>
  );
}
