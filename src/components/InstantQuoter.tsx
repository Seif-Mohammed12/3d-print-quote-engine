import { useEffect, useRef, useState } from "react";
import { PrintMark } from "@/components/Loading";
import { loadQuoterScript, QUOTER_KEY, resetQuoterScript, type QuoterOrderDetail } from "@/lib/print-quoter";

const READY_TIMEOUT_MS = 25_000;

type Status = "loading" | "ready" | "failed";

function orderTotal({ total_cents, currency }: QuoterOrderDetail) {
  if (!Number.isFinite(total_cents)) return null;
  const decimals = total_cents % 100 === 0 ? 0 : 2;
  const amount = (total_cents / 100).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${amount} ${currency}`;
}

/** The 3D Print OS quoter, plus the loading, failure and thank-you states around it. */
const InstantQuoter = () => {
  const quoterRef = useRef<HTMLElement>(null);
  const thanksRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const [placed, setPlaced] = useState<QuoterOrderDetail | null>(null);

  useEffect(() => {
    const quoter = quoterRef.current;
    if (!quoter) return;
    let active = true;

    const timer = window.setTimeout(() => setStatus("failed"), READY_TIMEOUT_MS);
    const onReady = () => {
      window.clearTimeout(timer);
      setStatus("ready");
    };
    const onOrder = (event: Event) => {
      const detail = (event as CustomEvent<QuoterOrderDetail>).detail;
      if (detail?.order) setPlaced(detail);
    };

    quoter.addEventListener("quoter:ready", onReady);
    quoter.addEventListener("quoter:order", onOrder);
    loadQuoterScript().catch(() => {
      if (!active) return;
      window.clearTimeout(timer);
      setStatus("failed");
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
      quoter.removeEventListener("quoter:ready", onReady);
      quoter.removeEventListener("quoter:order", onOrder);
    };
  }, [attempt]);

  useEffect(() => {
    if (placed) thanksRef.current?.scrollIntoView({ block: "center" });
  }, [placed]);

  const retry = () => {
    resetQuoterScript();
    setStatus("loading");
    setAttempt((n) => n + 1);
  };

  const total = placed ? orderTotal(placed) : null;

  return (
    <div className="max-w-[1100px]">
      <div ref={thanksRef} role="status">
        {placed ? (
          <div className="mb-6 border border-ink bg-card p-5 md:p-6">
            <h2 className="text-2xl font-bold tracking-[-0.02em]">Thank you. We have your order.</h2>
            <p className="mt-2 text-muted-foreground">
              Order <span className="font-semibold text-foreground">{placed.order.order_number}</span>
              {total ? <>, {total}</> : null}. Keep the number handy if you message us about it.
            </p>
          </div>
        ) : null}
      </div>

      <div className="relative min-h-[600px]">
        {/* Stays mounted under the other states, so a slow quoter can still take over when it's ready. */}
        <div className={status === "ready" ? undefined : "invisible absolute inset-0 overflow-hidden"}>
          <print-quoter
            key={attempt}
            ref={quoterRef}
            data-key={QUOTER_KEY}
            data-title="Price your 3D print"
            data-mode="dark"
            data-accent="#FF5A1F"
            data-background="#0F0F10"
            data-foreground="#ECE9E4"
            data-radius="2"
            data-font="Host Grotesk"
            data-font-url="https://fonts.googleapis.com/css2?family=Host+Grotesk:wght@400..800&family=Noto+Sans+Arabic:wght@400..700&display=swap"
            className="block w-full"
          />
        </div>

        {status === "loading" ? (
          <div role="status" className="relative flex min-h-[600px] flex-col items-center justify-center gap-6 border border-border bg-card p-6">
            <PrintMark />
            <p className="text-muted-foreground">Loading the price calculator…</p>
          </div>
        ) : null}

        {status === "failed" ? (
          <div role="alert" className="relative border border-border bg-card p-6 md:p-10">
            <h2 className="text-2xl font-bold tracking-[-0.02em]">The price calculator didn't load.</h2>
            <p className="mt-2 max-w-[52ch] text-muted-foreground">
              Try again, or send us your file on WhatsApp and we'll price it for you.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={retry} className="btn-primary">
                Retry
              </button>
              <a href="https://wa.me/201099228486" className="btn-secondary" rel="noopener">
                WhatsApp us
              </a>
            </div>
          </div>
        ) : null}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">Large models can take up to two minutes to price.</p>
    </div>
  );
};

export default InstantQuoter;
