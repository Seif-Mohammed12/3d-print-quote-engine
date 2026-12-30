import { useState, type ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import Navbar from "./Navbar";
import Footer from "./Footer";
import { isTransitioning } from "@/lib/page-transition";
import { cn } from "@/lib/utils";

const Layout = ({ children }: { children: ReactNode }) => {
  // A page opened by a photo transition is already being faded in by the browser.
  const [fadeIn] = useState(() => !isTransitioning());
  return (
  <MotionConfig reducedMotion="user">
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only z-50 bg-primary px-4 py-2 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-2"
      >
        Skip to content
      </a>
      <Navbar />
      <main id="main" className={cn("flex-1 pt-14", fadeIn && "page-in")}>
        {children}
      </main>
      <Footer />
    </div>
  </MotionConfig>
  );
};

export default Layout;
