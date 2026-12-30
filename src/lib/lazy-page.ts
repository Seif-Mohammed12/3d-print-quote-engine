import { lazy, type ComponentType } from "react";

// Pages download when they're first opened. The page before stays on screen meanwhile, so this counts
// the downloads under way and PageProgress shows a line for them.

let waiting = 0;
const listeners = new Set<() => void>();

function change(by: number) {
  waiting += by;
  listeners.forEach((tell) => tell());
}

export const pagesWaiting = {
  get: () => waiting > 0,
  subscribe: (tell: () => void) => {
    listeners.add(tell);
    return () => void listeners.delete(tell);
  },
};

export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  let started: ReturnType<typeof load> | undefined;
  const preload = () => {
    if (!started) {
      change(1);
      started = load().finally(() => change(-1));
      // A failed download can be tried again.
      started.catch(() => (started = undefined));
    }
    return started;
  };
  return Object.assign(lazy(preload), { preload });
}

/** Here rather than in App because product links start it early. */
export const ProductDetailPage = lazyPage(() => import("@/pages/ProductDetail"));
