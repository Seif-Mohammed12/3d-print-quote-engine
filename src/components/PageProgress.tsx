import { useSyncExternalStore } from "react";
import { pagesWaiting } from "@/lib/lazy-page";

/** One orange layer drawn along the top while the next page downloads. Quick pages never show it. */
export default function PageProgress() {
  const waiting = useSyncExternalStore(pagesWaiting.subscribe, pagesWaiting.get);
  return waiting ? <div className="page-progress" role="progressbar" aria-label="Loading page" /> : null;
}
