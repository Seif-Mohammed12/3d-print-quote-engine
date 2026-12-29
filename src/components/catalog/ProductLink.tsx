import type { MouseEvent } from "react";
import { Link, useNavigate, type LinkProps } from "react-router-dom";
import type { Product } from "@/lib/brand-catalog";
import { productHref } from "@/lib/catalog-format";
import { ProductDetailPage } from "@/lib/lazy-page";
import { canTransition, isTransitioning, transitionTo } from "@/lib/page-transition";

const onScreen = (el: HTMLElement) => {
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

/** A link to a product. The product's photo in the same list item grows into the page it opens. */
export default function ProductLink({ product, onClick, ...props }: Omit<LinkProps, "to"> & { product: Product }) {
  const navigate = useNavigate();
  const to = productHref(product);
  const preload = () => void ProductDetailPage.preload().catch(() => {});

  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const plainClick = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (event.defaultPrevented || !plainClick || !canTransition() || isTransitioning()) return;
    event.preventDefault();
    const link = event.currentTarget;
    const photo = (link.closest("li") ?? link).querySelector<HTMLElement>("[data-photo]");
    const from = window.location.href;
    try {
      await ProductDetailPage.preload();
    } catch {
      navigate(to); // The page's own error message takes it from here.
      return;
    }
    // Something else was opened while this page was downloading.
    if (window.location.href !== from || isTransitioning()) return;
    transitionTo(() => navigate(to), photo && onScreen(photo) ? photo : null);
  };

  return <Link {...props} to={to} onClick={open} onPointerEnter={preload} onFocus={preload} />;
}
