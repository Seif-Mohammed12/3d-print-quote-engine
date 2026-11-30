const QUOTER_SCRIPT = "https://3d-print-os.vercel.app/embed.js";

/** Publishable key: identifies the shop, safe in the browser. */
export const QUOTER_KEY = "pk_wlskm_-zPY_eeE4IyTO1-TNi";

export interface QuoterOrderDetail {
  order: { id: string; order_number: string | number };
  total_cents: number;
  currency: string;
}

let loading: Promise<void> | null = null;

/** Adds the 3D Print OS loader once, as a classic script. A failed load is dropped so it can be retried. */
export function loadQuoterScript(): Promise<void> {
  if (customElements.get("print-quoter")) return Promise.resolve();
  if (loading) return loading;

  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = QUOTER_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("The quoter script didn't load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** For Retry after a stalled download: forgets a script that never arrived. */
export function resetQuoterScript() {
  if (customElements.get("print-quoter")) return;
  document.querySelector(`script[src="${QUOTER_SCRIPT}"]`)?.remove();
  loading = null;
}
