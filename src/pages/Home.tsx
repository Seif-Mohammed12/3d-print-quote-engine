import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import Layout from "@/components/Layout";
import { LineLoading, SleeveLoading } from "@/components/Loading";
import ProductLink from "@/components/catalog/ProductLink";
import Sleeve from "@/components/catalog/Sleeve";
import CatalogueRow from "@/components/catalog/CatalogueRow";
import { PANELS_SLUG, PRE_ORDERS } from "../../shared/pre-order.js";
import { useProducts } from "@/hooks/use-brand-products";
import { catalogueNo, effectivePrice, firstColorHex, formatEGP, productCategoryLabel } from "@/lib/catalog-format";

/** Opens WhatsApp with the message written, so the studio can tell people when the panels are out. */
const PANELS_WHATSAPP = `https://wa.me/201099228486?text=${encodeURIComponent("Hi! Tell me when the PS5 sunset panels are out.")}`;

const commissions = [
  { to: "/quote", title: "Have an STL?", body: "Upload it and get a price in about a minute." },
  { to: "/contact", title: "Only have an idea?", body: "Send a sketch or a photo. We model it, then print it." },
  { to: "/contact?topic=volume", title: "Need 20 or more?", body: "Ask about volume runs for events, shops and teams." },
];

const terms = [
  { label: "Printed in", value: "About 48 hours" },
  { label: "Material", value: "PLA or PETG" },
  { label: "Pay", value: "InstaPay, Telda or mobile wallet, with a 50% deposit" },
  { label: "Get it", value: "Bosta delivery or free pickup, New Cairo" },
];

const Home = () => {
  const { data: products, isPending, isError } = useProducts();

  // Before the panels are published the opening asks people to message; after, it sells them.
  const panels = products?.find((p) => p.slug === PANELS_SLUG);
  const comingSoon = Boolean(products) && !panels;

  // The shelf: photographed pieces to browse. Everything else is listed below it.
  const shelf = useMemo(() => (products ?? []).filter((p) => p.images.length > 0).slice(0, 6), [products]);
  const rest = useMemo(() => (products ?? []).filter((p) => !shelf.some((s) => s.id === p.id)), [products, shelf]);

  return (
    <Layout>
      {/* Opening: the PS5 panels. No date until the studio has one. */}
      <section className="relative lg:min-h-[min(86vh,820px)]" aria-labelledby="home-title">
        <picture>
          <source
            media="(min-width: 768px)"
            srcSet="/images/hero-ps5-wide-1200.webp 1200w, /images/hero-ps5-wide-2000.webp 2000w"
            sizes="100vw"
            width={2000}
            height={1000}
          />
          <img
            src="/images/hero-ps5-phone-750.webp"
            srcSet="/images/hero-ps5-phone-750.webp 750w, /images/hero-ps5-phone-1200.webp 1200w"
            sizes="100vw"
            alt="A PS5 with sunset panels: blue fading through pink to orange, with palm trees and a raised badge, by the water at dusk"
            width={1200}
            height={900}
            fetchPriority="high"
            decoding="async"
            className="aspect-[4/3] w-full bg-black object-cover md:aspect-[2/1] lg:absolute lg:inset-0 lg:aspect-auto lg:h-full lg:object-[56%_60%]"
          />
        </picture>
        {/* Neutral shade behind the text side so the copy stays readable over the picture */}
        <div className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(to_left,hsl(var(--background)/0.9)_0%,hsl(var(--background)/0.72)_38%,transparent_60%)] lg:block" aria-hidden="true" />
        <div className="frame relative lg:flex lg:min-h-[min(86vh,820px)] lg:items-end lg:pb-16">
          <div className="pt-8 lg:ml-auto lg:w-[44%] lg:pt-0">
            <p className="font-semibold">{comingSoon ? "Coming soon" : `Pre-order now. ${PRE_ORDERS[PANELS_SLUG].timing}`}</p>
            <h1 id="home-title" className="mt-3 text-[48px] font-bold leading-[0.95] tracking-[-0.04em] md:text-[72px] lg:text-[80px] xl:text-[88px]">
              Your PS5,
              <br />
              at sunset.
            </h1>
            <p className="mt-5 max-w-md text-muted-foreground md:text-lg lg:text-foreground/90">
              {comingSoon
                ? "Printed panels for the PS5 Slim, wrapped in a matte sunset. Message us and we'll tell you when they're out."
                : "Two printed panels for the left side of your PS5 Slim, wrapped in a matte sunset, with the badge already on."}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              {comingSoon ? (
                <a href={PANELS_WHATSAPP} className="btn-primary" rel="noopener">
                  Tell me when they're out
                </a>
              ) : (
                <Link to={`/products/${PANELS_SLUG}`} className="btn-primary">
                  Pre-order{panels ? ` · ${formatEGP(effectivePrice(panels))}` : ""}
                </Link>
              )}
              <Link to="/products" className="btn-secondary">
                Browse the shop
              </Link>
            </div>
            <p className="mt-5 text-sm text-muted-foreground lg:text-foreground/80">Pictured: a 3D render. The finished panels may look a little different.</p>
          </div>
        </div>
      </section>

      {/* Who we are, in one line, for anyone who isn't here for the panels */}
      <section className="frame mt-14 md:mt-20" aria-labelledby="studio-title">
        <h2 id="studio-title" className="text-[32px] font-bold leading-[1.02] tracking-[-0.03em] md:text-5xl">
          One layer at a time.
        </h2>
        <p className="mt-4 max-w-md text-muted-foreground md:text-lg">
          We bring ideas to life on our printers in New Cairo: our own designs, or the one you send us.
        </p>
        <Link to="/quote" className="link-quiet mt-2 inline-flex min-h-11 items-center text-[15px]">
          Get an instant quote
        </Link>
      </section>

      {/* The shelf: a few pieces to look at, no buttons. Buying happens on each product's page. */}
      <section className="mt-14 md:mt-20" aria-labelledby="shelf-title">
        <div className="frame">
          <div className="flex items-center justify-between gap-4 border-b border-border">
          <h2 id="shelf-title" className="text-sm font-semibold text-muted-foreground">On the shelf</h2>
          <Link to="/products" className="link-quiet inline-flex min-h-11 shrink-0 items-center text-[15px] text-muted-foreground hover:text-foreground">
            See everything
          </Link>
          </div>
        </div>

        {isError ? (
          <p className="frame py-8 text-muted-foreground">
            The catalogue didn't load. Refresh, or <a href="https://wa.me/201099228486" className="link-quiet text-foreground" rel="noopener">message us on WhatsApp</a>.
          </p>
        ) : (
          <ul className="frame mt-5 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto pb-2 md:grid md:grid-cols-2 md:gap-6 lg:grid-cols-3 md:overflow-visible">
            {isPending
              ? Array.from({ length: 3 }).map((_, i) => (
                  <li key={i} className="w-[86%] flex-none md:w-auto" aria-hidden="true">
                    <SleeveLoading delay={i * 0.3} />
                    <LineLoading className="mt-3 h-5 w-2/3" />
                    <LineLoading className="mt-2 h-4 w-1/3" />
                  </li>
                ))
              : shelf.map((product, idx) => (
                  <li key={product.id} className="w-[86%] flex-none snap-start md:w-auto">
                    <ProductLink product={product} className="group block">
                      <Sleeve
                        src={product.images[0]}
                        alt=""
                        catalogueNo={catalogueNo(products, product.id)}
                        spineHex={firstColorHex(product)}
                        spineColors={product.primaryColors.map((c) => c.hex)}
                        loading={idx < 2 ? "eager" : "lazy"}
                      />
                      <span className="mt-3 flex items-baseline justify-between gap-3">
                        <span className="min-w-0 text-lg font-semibold leading-tight tracking-[-0.01em] group-hover:underline group-hover:decoration-ink group-hover:decoration-2 group-hover:underline-offset-4">
                          {product.name}
                        </span>
                        <span className="shrink-0 text-[15px] text-muted-foreground">{formatEGP(effectivePrice(product))}</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{productCategoryLabel(product)}</span>
                    </ProductLink>
                  </li>
                ))}
          </ul>
        )}
      </section>

      {/* Everything else on the shelf, as a ruled list */}
      {rest.length ? (
        <section className="frame mt-14 md:mt-20" aria-labelledby="more-title">
          <h2 id="more-title" className="border-b border-border pb-3 text-sm font-semibold text-muted-foreground">
            Also in the catalogue
          </h2>
          <div className="ruled border-b border-border">
            {rest.map((product) => (
              <CatalogueRow key={product.id} product={product} catalogueNo={catalogueNo(products, product.id)} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Commissions: custom work, set denser and quieter than the shop */}
      <section className="mt-16 bg-card md:mt-24" aria-labelledby="custom-title">
        <div className="frame grid gap-8 py-12 md:grid-cols-12 md:py-16">
          <div className="md:col-span-4">
            <h2 id="custom-title" className="text-[28px] font-bold leading-[1.05] tracking-[-0.03em] md:text-4xl">
              Print your own thing.
            </h2>
            <p className="mt-3 max-w-sm text-muted-foreground">Same printers, same 48 hours, your design.</p>
          </div>
          <ul className="ruled border-y border-border md:col-span-8">
            {commissions.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="group flex items-center justify-between gap-6 py-5">
                  <span>
                    <span className="block text-lg font-semibold tracking-[-0.01em]">{item.title}</span>
                    <span className="mt-0.5 block text-muted-foreground">{item.body}</span>
                  </span>
                  <ArrowUpRight
                    className="h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-ink"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Terms of sale: one ruled table, no cards */}
      <section className="frame mt-12 md:mt-16" aria-label="How buying works">
        <dl className="grid grid-cols-2 border-y border-border md:grid-cols-4">
          {terms.map((term, i) => (
            <div
              key={term.label}
              className={`py-4 pr-4 ${i % 2 === 1 ? "border-l border-border pl-4" : ""} ${i >= 2 ? "border-t border-border md:border-t-0" : ""} ${
                i >= 1 ? "md:border-l md:pl-4" : ""
              }`}
            >
              <dt className="text-sm text-muted-foreground">{term.label}</dt>
              <dd className="mt-1 font-medium leading-snug">{term.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* The maker: the widest gap on the page sits above this */}
      <section className="frame mb-20 mt-28 grid gap-8 md:mb-28 md:mt-40 md:grid-cols-12 md:gap-10" aria-labelledby="maker-title">
        <div className="md:col-span-7">
          <h2 id="maker-title" className="text-[32px] font-bold leading-[1.02] tracking-[-0.03em] md:text-5xl">
            Bringing ideas to life, one layer at a time.
          </h2>
          <p className="mt-5 max-w-md text-muted-foreground">
            3D Print It is a small 3D printing studio in New Cairo, founded in 2021. We print custom work, from files, sketches or ideas, and design our own desk gear and decor.
          </p>
          <p className="mt-5 font-bold">Your idea. Our printers. Made real.</p>
          <Link to="/about" className="link-quiet mt-4 inline-flex min-h-11 items-center text-[15px]">
            More about the studio
          </Link>
        </div>
      </section>

    </Layout>
  );
};

export default Home;
