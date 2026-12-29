import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { isChatEnabled, isChatHiddenOn } from "@/lib/chat";

const ChatWidget = lazy(() => import("./ChatWidget"));

/**
 * Waits until the page has loaded and gone quiet, asks the server whether the assistant is on,
 * and only then downloads the widget. Once loaded it stays mounted, so the conversation
 * survives a visit to a page where it is hidden.
 */
export default function ChatGate() {
  const { pathname } = useLocation();
  const hidden = isChatHiddenOn(pathname);
  const [idle, setIdle] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let timer = 0;
    const onLoaded = () => {
      timer = window.setTimeout(() => setIdle(true), 1500);
    };
    if (document.readyState === "complete") onLoaded();
    else window.addEventListener("load", onLoaded, { once: true });
    return () => {
      window.removeEventListener("load", onLoaded);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!idle || hidden || checked) return;
    let active = true;
    isChatEnabled().then((on) => {
      if (!active) return;
      setChecked(true);
      setEnabled(on);
    });
    return () => {
      active = false;
    };
  }, [idle, hidden, checked]);

  if (!enabled) return null;
  return (
    <Suspense fallback={null}>
      <ChatWidget hidden={hidden} onDisabled={() => setEnabled(false)} />
    </Suspense>
  );
}
