import { useState, type CSSProperties } from "react";
import { PrintMark } from "@/components/Loading";

/** How far the copy in index.html has printed, so this one carries on instead of starting over. */
function alreadyPrinted() {
  const [animation] = document.querySelector("#root > .boot .print-layers")?.getAnimations?.() ?? [];
  return Math.round(Number(animation?.currentTime) || 0);
}

/** Fills the screen while the first page, or the customer's account, loads. */
export default function RouteFallback({ label = "Loading page" }: { label?: string }) {
  const [printed] = useState(alreadyPrinted);
  return (
    <div className="boot" role="status" style={{ "--printed": `-${printed}ms` } as CSSProperties}>
      <span className="sr-only">{label}</span>
      <PrintMark />
      <p className="slow-note" aria-hidden="true">
        Still loading. Hang on a moment.
      </p>
    </div>
  );
}
