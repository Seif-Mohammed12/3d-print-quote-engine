import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { pageShown } from "@/lib/page-transition";

export default function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    pageShown();
  }, [pathname]);

  return null;
}
