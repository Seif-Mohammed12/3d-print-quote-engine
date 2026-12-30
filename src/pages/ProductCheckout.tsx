import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import Layout from "@/components/Layout";
import { RowsLoading } from "@/components/Loading";
import SectionHeading from "@/components/SectionHeading";
import CheckoutAuthPrompt from "@/components/CheckoutAuthPrompt";
import { toast } from "sonner";
import { useCart, type ProductCartItem } from "@/lib/cart-context";
import type { Product, SelectedOption } from "@/lib/brand-catalog";
import { liveOptions, optionForOrder, priceWithOptions } from "@/lib/catalog-format";
import {
  getProduct,
  type PaymentMethod,
  type ProductOrderCustomer,
  type ProductOrderDraft,
  type ShippingMethod,
} from "@/lib/product-order";
import { useQuery, useQueries } from "@tanstack/react-query";
import { fetchProductByBrandAndId, mapDbProductToLegacyProduct } from "@/lib/products-api";
import { createOrderRecord } from "@/lib/orders-api";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { DepositNotice } from "@/components/DepositPanel";
import { PAYMENT_METHODS, depositFor } from "../../shared/order-deposit.js";
import { BOSTA_GOVERNORATES, bostaDelivery, findArea, findGovernorate } from "../../shared/bosta.js";
import { DELIVERY_PRICE_NOTE, DELIVERY_PRICE_RANGE, deliveryCostNote, deliveryPrice, totalLabel } from "../../shared/delivery.js";
import { preOrderFor } from "../../shared/pre-order.js";
import { sessionStore } from "@/lib/storage";

type CheckoutMode = "loading" | "single" | "cart" | "empty";

type CartLineResolved = {
  item: ProductCartItem;
  product: Product | null;
  itemName: string;
  primary: { name: string } | null;
  secondary: { name: string } | null;
  hasSecondaryColors: boolean;
  options: SelectedOption[];
  unitPrice: number;
  lineSubtotal: number;
};

export default function ProductCheckout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // The address decides what is being bought, so refresh, Back and signing in can't change it.
  const buyNow = searchParams.get("mode") === "buy-now";
  const returnTo = `${location.pathname}${location.search}`;
  const { clearProductCart, productCart } = useCart();
  const { user } = useAuth();
  const [guestMode, setGuestMode] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>("loading");
  const [draft, setDraft] = useState<ProductOrderDraft | null>(null);
  const [shipping, setShipping] = useState<ShippingMethod>("pickup");
  const [payment, setPayment] = useState<PaymentMethod>("instapay");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [customer, setCustomer] = useState<ProductOrderCustomer>({
    name: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    governorate: "",
    notes: "",
  });

  useEffect(() => {
    if (!buyNow) {
      setCheckoutMode(productCart.length > 0 ? "cart" : "empty");
      return;
    }

    const raw = sessionStore.getItem("productOrderDraft");
    try {
      const saved = raw ? (JSON.parse(raw) as ProductOrderDraft) : null;
      setDraft(saved);
      setCheckoutMode(saved ? "single" : "empty");
    } catch {
      setCheckoutMode("empty");
    }
    // Intentionally reads `productCart` only on entry; an emptied cart is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyNow]);

  useEffect(() => {
    let cancelled = false;

    const bootstrapCustomer = async () => {
      if (!supabase || !user?.id) return;

      const { data } = await supabase
        .from("customer_profiles")
        .select("full_name, phone, address_line1, address_line2, city, governorate")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      const savedGovernorate = findGovernorate(data?.governorate);
      setCustomer((prev) => ({
        ...prev,
        name: prev.name || data?.full_name || user.user_metadata?.full_name || "",
        email: prev.email || user.email || "",
        phone: prev.phone || data?.phone || "",
        addressLine1: prev.addressLine1 || data?.address_line1 || "",
        addressLine2: prev.addressLine2 || data?.address_line2 || "",
        // Saved addresses are free text: keep only what is on Bosta's list, and let the customer pick the rest.
        ...(prev.governorate ? {} : { governorate: savedGovernorate?.name || "", city: findArea(savedGovernorate, data?.city)?.name || "" }),
      }));
    };

    void bootstrapCustomer();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.email, user?.user_metadata?.full_name]);

  const { data: liveProduct, isPending: liveProductPending } = useQuery({
    queryKey: ["checkout-product", draft?.brand, draft?.productId],
    enabled: checkoutMode === "single" && Boolean(draft?.brand && draft?.productId),
    queryFn: async () => {
      if (!draft) return null;
      return fetchProductByBrandAndId(draft.brand, draft.productId);
    },
    retry: 1,
  });

  const cartQueries = useQueries({
    queries:
      checkoutMode === "cart"
        ? productCart.map((item) => ({
            queryKey: ["checkout-cart-line", item.brand, item.productId] as const,
            queryFn: () => fetchProductByBrandAndId(item.brand, item.productId),
            enabled: checkoutMode === "cart",
            retry: 1,
          }))
        : [],
  });

  const product = useMemo(() => {
    if (checkoutMode !== "single" || !draft) return null;
    if (liveProduct) return mapDbProductToLegacyProduct(liveProduct);
    return getProduct(draft.brand, draft.productId);
  }, [checkoutMode, draft, liveProduct]);

  const cartLines: CartLineResolved[] = useMemo(() => {
    if (checkoutMode !== "cart") return [];
    return productCart.map((item, idx) => {
      const live = cartQueries[idx]?.data;
      const legacy = live ? mapDbProductToLegacyProduct(live) : getProduct(item.brand, item.productId);
      const qty = Math.max(1, item.qty || 1);
      // Charge the live catalogue price and option adjustments (the server enforces both),
      // not the price saved in the cart.
      const options = legacy ? liveOptions(legacy, item.options) : item.options || [];
      const unitPrice = legacy ? priceWithOptions(legacy, options) : item.unitPrice;
      const lineSubtotal = unitPrice * qty;
      if (!legacy) {
        return {
          item,
          product: null,
          itemName: item.productName || "Product unavailable",
          primary: null,
          secondary: null,
          hasSecondaryColors: false,
          options,
          unitPrice,
          lineSubtotal,
        };
      }
      const primary = legacy.primaryColors.find((c) => c.id === item.primaryColorId) || null;
      const secondary = legacy.secondaryColors.find((c) => c.id === item.secondaryColorId) || null;
      return {
        item,
        product: legacy,
        itemName: legacy.name,
        primary,
        secondary,
        hasSecondaryColors: legacy.secondaryColors.length > 0,
        options,
        unitPrice,
        lineSubtotal,
      };
    });
  }, [checkoutMode, productCart, cartQueries]);

  const primary = useMemo(() => {
    if (!draft || !product) return null;
    return product.primaryColors.find((c) => c.id === draft.primaryColorId) || null;
  }, [draft, product]);

  const secondary = useMemo(() => {
    if (!draft || !product) return null;
    return product.secondaryColors.find((c) => c.id === draft.secondaryColorId) || null;
  }, [draft, product]);
  const hasSingleSecondaryColors = useMemo(() => {
    if (!product) return false;
    return product.secondaryColors.length > 0;
  }, [product]);

  const singleOptions = useMemo(() => (draft && product ? liveOptions(product, draft.options) : []), [draft, product]);
  const unitPrice = useMemo(() => {
    if (!draft || !product) return 0;
    return priceWithOptions(product, singleOptions);
  }, [draft, product, singleOptions]);

  const singleSubtotal = useMemo(() => {
    if (!draft) return 0;
    return unitPrice * Math.max(1, draft.qty || 1);
  }, [draft, unitPrice]);

  const cartSubtotal = useMemo(() => {
    if (checkoutMode !== "cart") return 0;
    return cartLines.reduce((sum, line) => sum + line.lineSubtotal, 0);
  }, [checkoutMode, cartLines]);

  const subtotal = checkoutMode === "cart" ? cartSubtotal : singleSubtotal;

  const governorate = findGovernorate(customer.governorate);
  const area = findArea(governorate, customer.city);
  // The server works this out again from the same list. 0 means pickup, or a price we confirm later.
  const shippingCost = shipping === "bosta" && governorate ? deliveryPrice(governorate.name) ?? 0 : 0;
  const total = subtotal + shippingCost;
  const deposit = depositFor(subtotal, shippingCost);
  const shippingText =
    shipping === "bosta" && !governorate ? "Choose your governorate" : deliveryCostNote(shipping, shippingCost) || `${shippingCost} EGP`;

  const cartPending = checkoutMode === "cart" && cartQueries.some((q) => q.isPending);
  const cartReady = checkoutMode === "cart" && !cartPending;

  useEffect(() => {
    if (checkoutMode !== "single" || !draft) return;
    // Wait for the live lookup before deciding the product is gone (a fresh page has no cache).
    if (!product && !liveProductPending) {
      toast.error("Product not found");
      navigate("/products", { replace: true });
    }
  }, [checkoutMode, draft, product, liveProductPending, navigate]);

  useEffect(() => {
    if (!cartReady) return;
    const missing = cartLines.filter((l) => !l.product);
    if (missing.length > 0) {
      toast.error("One or more products could not be loaded.");
      navigate("/product-cart", { replace: true });
    }
  }, [cartReady, cartLines, navigate]);

  if (checkoutMode === "loading" || (checkoutMode === "cart" && cartPending) || (checkoutMode === "single" && !product && liveProductPending)) {
    return (
      <Layout>
        <section className="section-padding">
          <div className="container mx-auto max-w-3xl">
            <SectionHeading title="Checkout" subtitle="Loading your order…" />
            <RowsLoading rows={2} label="Loading your order" />
          </div>
        </section>
      </Layout>
    );
  }

  if (
    checkoutMode === "empty" ||
    (checkoutMode === "cart" && productCart.length === 0)
  ) {
    return (
      <Layout>
        <section className="section-padding">
          <div className="container mx-auto max-w-3xl">
            <SectionHeading title="Checkout" subtitle="No products in your cart yet." />
            <button
              type="button"
              onClick={() => navigate("/product-cart")}
              className="mt-6 rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-foreground"
            >
              View cart
            </button>
          </div>
        </section>
      </Layout>
    );
  }

  if (checkoutMode === "single" && (!draft || !product)) {
    return (
      <Layout>
        <section className="section-padding">
          <div className="container mx-auto max-w-3xl">
            <SectionHeading title="Checkout" subtitle="No product selected yet." />
            <button
              onClick={() => navigate("/")}
              className="mt-6 rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-foreground"
            >
              Go home
            </button>
          </div>
        </section>
      </Layout>
    );
  }

  if (checkoutMode === "cart" && cartReady && !cartLines.every((l) => l.product)) {
    return null;
  }

  if (!user && !guestMode) {
    return (
      <Layout>
        <section className="section-padding">
          <div className="container mx-auto max-w-4xl space-y-6">
            <SectionHeading
              title="Checkout"
              subtitle="Choose how you want to continue before placing your order."
            />
            <CheckoutAuthPrompt
              title="Continue to checkout"
              subtitle="Sign in to track this order in your account, or continue as guest and still receive confirmation emails."
              onLogin={() => navigate("/login", { state: { from: returnTo } })}
              onSignup={() => navigate("/signup", { state: { from: returnTo } })}
              onContinueGuest={() => setGuestMode(true)}
            />
          </div>
        </section>
      </Layout>
    );
  }

  const requiresAddress = shipping === "bosta";

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (requiresAddress) {
      const problem = customer.addressLine1.trim() ? bostaDelivery(customer.governorate, customer.city).error : "Please fill in your street and building.";
      if (problem) {
        toast.error(problem);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const shippingPayload = {
        method: shipping,
        provider: shipping === "bosta" ? "Bosta" : "Pickup",
        cost: shippingCost,
        address:
          shipping === "bosta"
            ? {
                line1: customer.addressLine1,
                line2: customer.addressLine2,
                city: customer.city,
                governorate: customer.governorate,
              }
            : null,
      };

      const customerPayload = {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        notes: customer.notes,
      };

      const totalsPayload = {
        subtotal,
        shipping: shippingCost,
        total,
        currency: "EGP",
      };

      const payload =
        checkoutMode === "cart"
          ? {
              orderType: "product",
              createdAt: new Date().toISOString(),
              isMultiItem: true,
              items: cartLines
                .filter((l) => l.product)
                .map((line) => ({
                  itemType: line.item.isBundle ? "bundle" : "product",
                  isBundle: Boolean(line.item.isBundle),
                  brand: line.item.brand,
                  productId: line.product!.id,
                  name: line.product!.name,
                  qty: line.item.qty,
                  unitPrice: line.unitPrice,
                  subtotal: line.lineSubtotal,
                  primaryColor: line.primary?.name || "",
                  secondaryColor: line.secondary?.name || "",
                  primaryColorId: line.item.primaryColorId || "",
                  secondaryColorId: line.item.secondaryColorId || "",
                  options: line.options.map(optionForOrder),
                  bundleItems: line.item.bundleItems || line.product!.bundleItems || [],
                  discount:
                    line.product!.discount?.enabled && line.product!.discount.price
                      ? { oldPrice: line.product!.basePrice, newPrice: line.product!.discount.price }
                      : null,
                })),
              brand: cartLines[0]?.item.brand ?? "",
              product: null,
              shipping: shippingPayload,
              payment: { method: payment },
              customer: customerPayload,
              totals: totalsPayload,
            }
          : {
              orderType: "product",
              createdAt: new Date().toISOString(),
              brand: draft!.brand,
              product: {
                itemType: draft!.isBundle ? "bundle" : "product",
                isBundle: Boolean(draft!.isBundle),
                id: product!.id,
                name: product!.name,
                qty: draft!.qty,
                unitPrice,
                subtotal,
                primaryColor: primary?.name || "",
                secondaryColor: secondary?.name || "",
                primaryColorId: draft!.primaryColorId || "",
                secondaryColorId: draft!.secondaryColorId || "",
                options: singleOptions.map(optionForOrder),
                bundleItems: draft!.bundleItems || product!.bundleItems || [],
                discount: product!.discount?.enabled
                  ? { oldPrice: product!.basePrice, newPrice: product!.discount.price }
                  : null,
              },
              shipping: shippingPayload,
              payment: { method: payment },
              customer: customerPayload,
              totals: totalsPayload,
            };

      const created = await createOrderRecord(payload);
      const persistedOrder = created?.order || null;

      // The server prices the order and sends the emails; show what it actually recorded.
      const serverItems = Array.isArray(created?.items) && created.items.length > 0 ? created.items : null;
      const payloadWithOrder = {
        ...payload,
        ...(serverItems && checkoutMode === "cart" ? { items: serverItems } : {}),
        ...(serverItems && checkoutMode !== "cart" ? { product: { ...serverItems[0], id: serverItems[0].productId } } : {}),
        totals: created?.totals || payload.totals,
        deposit: created?.deposit,
        payTo: created?.payTo,
        orderId: persistedOrder?.id,
        orderCode: persistedOrder?.order_code,
      };

      sessionStore.setItem("lastProductOrder", JSON.stringify(payloadWithOrder));
      toast.success(
        created?.emailSent === false
          ? "Order placed. We couldn't email you, so keep this page open to pay the deposit."
          : "Order placed. Pay the deposit to confirm it."
      );
      navigate("/product-order-confirmation", { replace: true });
      // Buy now leaves whatever else is in the cart alone.
      if (checkoutMode === "cart") clearProductCart();
      else sessionStore.removeItem("productOrderDraft");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Failed to place order");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Layout>
      <section className="section-padding">
        <div className="container mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-4">
            <SectionHeading title="Checkout" subtitle="Review your order and enter shipping details." />
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary transition-all"
            >
              Back
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <motion.div
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                className="panel p-6 space-y-4"
              >
                <h3 className="font-heading font-semibold text-foreground">Order Summary</h3>

                {checkoutMode === "cart" ? (
                  <div className="space-y-4">
                    {cartLines
                      .filter((l) => l.product)
                      .map((line, idx, arr) => (
                        <div
                          key={line.item.id}
                          className={`flex items-start justify-between gap-4 ${
                            idx < arr.length - 1 ? "border-b border-border/50 pb-4" : ""
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-foreground">{line.itemName}</p>
                              {line.item.isBundle ? (
                                <span className="text-sm font-normal text-ink">
                                  Bundle
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                              Qty {line.item.qty}
                              {line.product?.primaryColors.length ? ` • Primary: ${line.primary?.name || "—"}` : ""}
                              {line.hasSecondaryColors ? ` • Secondary: ${line.secondary?.name || "—"}` : ""}
                            </p>
                            {preOrderFor(line.product?.slug) ? <p className="mt-1 text-xs text-ink">Pre-order. {preOrderFor(line.product?.slug)?.timing}</p> : null}
                            {line.options.length ? (
                              <p className="text-xs text-muted-foreground">{line.options.map((o) => `${o.groupName}: ${o.valueLabel}`).join(" • ")}</p>
                            ) : null}
                            {line.item.isBundle && (line.item.bundleItems?.length || line.product?.bundleItems?.length) ? (
                              <p className="text-xs text-muted-foreground mt-1">
                                Includes: {(line.item.bundleItems || line.product?.bundleItems || []).map((bundleItem) => `${bundleItem.name}${bundleItem.qty > 1 ? ` x${bundleItem.qty}` : ""}`).join(", ")}
                              </p>
                            ) : null}
                          </div>
                          <p className="font-semibold text-primary shrink-0">
                            {line.lineSubtotal.toFixed(0)} EGP
                          </p>
                        </div>
                      ))}
                    <div className="flex items-center justify-between text-sm pt-1">
                      <span className="text-muted-foreground">Shipping</span>
                      <span className="text-foreground font-medium">
                        {shipping === "pickup" ? shippingText : `Bosta: ${shippingText}`}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-4 border-b border-border/50 pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-foreground">{product!.name}</p>
                          {draft!.isBundle ? (
                            <span className="text-sm font-normal text-ink">
                              Bundle
                            </span>
                          ) : null}
                        </div>
                        {product!.primaryColors.length ? (
                          <p className="text-xs text-muted-foreground mt-1">
                            Primary: {primary?.name || "—"}
                            {hasSingleSecondaryColors ? ` • Secondary: ${secondary?.name || "—"}` : ""}
                          </p>
                        ) : null}
                        {preOrderFor(product!.slug) ? <p className="mt-1 text-xs text-ink">Pre-order. {preOrderFor(product!.slug)?.timing}</p> : null}
                        {singleOptions.length ? (
                          <p className="text-xs text-muted-foreground">{singleOptions.map((o) => `${o.groupName}: ${o.valueLabel}`).join(" • ")}</p>
                        ) : null}
                        {draft!.isBundle && (draft!.bundleItems?.length || product!.bundleItems?.length) ? (
                          <p className="text-xs text-muted-foreground mt-1">
                            Includes: {(draft!.bundleItems || product!.bundleItems || []).map((bundleItem) => `${bundleItem.name}${bundleItem.qty > 1 ? ` x${bundleItem.qty}` : ""}`).join(", ")}
                          </p>
                        ) : null}
                      </div>
                      <p className="shrink-0 font-semibold text-primary">{subtotal.toFixed(0)} EGP</p>
                    </div>

                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Qty</span>
                      <span className="text-foreground font-medium">{draft!.qty}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Unit price</span>
                      <span className="text-foreground font-medium">{unitPrice.toFixed(0)} EGP</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Shipping</span>
                      <span className="text-foreground font-medium">
                        {shipping === "pickup" ? shippingText : `Bosta: ${shippingText}`}
                      </span>
                    </div>
                  </>
                )}
              </motion.div>

              <motion.form
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={placeOrder}
                className="panel p-6 space-y-6"
              >
                <h3 className="font-heading font-semibold text-foreground">Shipping & Payment</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-foreground mb-2 block">Shipping method</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={shipping === "pickup"}
                        onClick={() => setShipping("pickup")}
                        className={`p-3 rounded-lg text-sm transition-all ${
                          shipping === "pickup"
                            ? "bg-primary/15 border border-primary/50 text-foreground"
                            : "bg-secondary border border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Pickup
                      </button>
                      <button
                        type="button"
                        aria-pressed={shipping === "bosta"}
                        onClick={() => setShipping("bosta")}
                        className={`p-3 rounded-lg text-sm transition-all ${
                          shipping === "bosta"
                            ? "bg-primary/15 border border-primary/50 text-foreground"
                            : "bg-secondary border border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Bosta delivery
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">
                      Pickup is free, in New Cairo. Delivery is {DELIVERY_PRICE_RANGE} for most areas.
                    </p>
                    {shipping === "bosta" ? <p className="text-xs text-muted-foreground mt-2">{DELIVERY_PRICE_NOTE}</p> : null}
                  </div>

                  <div>
                    <label className="text-sm font-medium text-foreground mb-2 block">Pay with</label>
                    <div className="grid grid-cols-3 gap-2">
                      {PAYMENT_METHODS.map((method) => (
                        <button
                          key={method.id}
                          type="button"
                          aria-pressed={payment === method.id}
                          onClick={() => setPayment(method.id)}
                          className={`p-3 rounded-lg text-sm transition-all ${
                            payment === method.id
                              ? "bg-primary/15 border border-primary/50 text-foreground"
                              : "bg-secondary border border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {method.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">For the deposit and the rest. We don't take cash.</p>
                  </div>
                </div>

                <h3 className="font-heading font-semibold text-foreground">Customer details</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-foreground mb-1.5 block">Full name *</label>
                    <input
                      required
                      value={customer.name}
                      onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      placeholder="Your name"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground mb-1.5 block">Email *</label>
                    <input
                      type="email"
                      required
                      value={customer.email}
                      onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      placeholder="you@email.com"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground mb-1.5 block">Phone *</label>
                    <input
                      required
                      value={customer.phone}
                      onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      placeholder="+20 ..."
                    />
                  </div>
                </div>

                {requiresAddress && (
                  <>
                    <h3 className="font-heading font-semibold text-foreground">Shipping address</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="governorate" className="text-sm font-medium text-foreground mb-1.5 block">Governorate *</label>
                        <select
                          id="governorate"
                          required
                          value={governorate?.name || ""}
                          onChange={(e) => setCustomer({ ...customer, governorate: e.target.value, city: "" })}
                          className="w-full min-h-11 px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                        >
                          <option value="">Choose your governorate</option>
                          {BOSTA_GOVERNORATES.map((g) => (
                            <option key={g.name} value={g.name} disabled={g.areas.length === 0}>
                              {g.name} · {g.ar}
                              {g.areas.length === 0 ? " (no delivery)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="area" className="text-sm font-medium text-foreground mb-1.5 block">Area *</label>
                        <select
                          id="area"
                          required
                          disabled={!governorate}
                          value={area?.name || ""}
                          onChange={(e) => setCustomer({ ...customer, city: e.target.value })}
                          className="w-full min-h-11 px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-60"
                        >
                          <option value="">{governorate ? "Choose your area" : "Choose the governorate first"}</option>
                          {governorate?.areas.map(([name, arabic]) => (
                            <option key={name} value={name}>
                              {name} · {arabic}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-xs text-muted-foreground md:col-span-2" role="status">
                        {area?.partial
                          ? `Bosta doesn't reach every place in ${area.name}. We'll check your address and message you if there's a problem.`
                          : "These are the areas Bosta delivers to. Can't find yours? Ask us on WhatsApp before you order."}
                      </p>
                      <div className="md:col-span-2">
                        <label htmlFor="address-line1" className="text-sm font-medium text-foreground mb-1.5 block">Address line 1 *</label>
                        <input
                          id="address-line1"
                          required
                          value={customer.addressLine1}
                          onChange={(e) => setCustomer({ ...customer, addressLine1: e.target.value })}
                          className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                          placeholder="Street, building, apartment"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="text-sm font-medium text-foreground mb-1.5 block">Address line 2 (optional)</label>
                        <input
                          value={customer.addressLine2}
                          onChange={(e) => setCustomer({ ...customer, addressLine2: e.target.value })}
                          className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                          placeholder="Landmark, floor, etc."
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">Notes (optional)</label>
                  <textarea
                    rows={3}
                    value={customer.notes}
                    onChange={(e) => setCustomer({ ...customer, notes: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-lg bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none"
                    placeholder="Any special notes..."
                  />
                </div>

                <DepositNotice deposit={deposit} delivery={{ method: shipping, cost: shippingCost }} />

                <button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="w-full py-3 rounded-lg bg-primary text-primary-foreground font-semibold transition-all disabled:opacity-50"
                >
                  {isSubmitting ? "Placing order..." : "Place order"}
                </button>
              </motion.form>
            </div>

            <div className="lg:col-span-1">
              <motion.div
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                className="panel p-6 sticky top-24 space-y-4"
              >
                <h3 className="font-heading font-semibold text-foreground">Total</h3>
                <div className="space-y-2 pb-4 border-b border-border">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="text-foreground">{subtotal.toFixed(0)} EGP</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Shipping</span>
                    <span className="text-foreground">{shippingText}</span>
                  </div>
                </div>

                <div className="flex justify-between items-center gap-3">
                  <span className="text-lg font-semibold leading-tight text-foreground">{totalLabel(shipping, shippingCost)}</span>
                  <p className="shrink-0 whitespace-nowrap text-3xl font-heading font-bold">{total.toFixed(0)} EGP</p>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between font-semibold text-foreground">
                    <span>Deposit after ordering</span>
                    <span>{deposit.amount.toFixed(0)} EGP</span>
                  </div>
                  <div className="flex justify-between gap-3 text-muted-foreground">
                    <span>{shipping === "pickup" ? "Due at pickup" : shippingCost > 0 ? "Due before shipping" : "Due before shipping, plus delivery"}</span>
                    <span className="shrink-0">{deposit.balance.toFixed(0)} EGP</span>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground bg-primary/10 p-3 rounded-lg">
                  {shipping === "bosta" && governorate && !shippingCost
                    ? `We’ll confirm the production time and the delivery cost to ${governorate.name} after we receive your order.`
                    : "We’ll confirm the production time after we receive your order."}
                </p>
              </motion.div>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}

