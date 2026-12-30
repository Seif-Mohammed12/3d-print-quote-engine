import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

// Everything a customer sees while waiting is something being printed: layers build from the bottom
// up behind a small orange print head. The styles are the .print-* classes in index.css.

const late = (seconds: number) => ({ "--print-delay": `${seconds}s` }) as CSSProperties;

/** The cube mark printing itself. index.html shows the same markup before the app has loaded. */
export function PrintMark({ className }: { className?: string }) {
  return (
    <span className={cn("print-mark", className)} aria-hidden="true">
      <img src="/brand/mark-orange.svg" alt="" />
      <img src="/brand/mark-orange.svg" alt="" className="print-layers" />
      <span className="print-head" />
    </span>
  );
}

/** An empty 4:3 frame being printed. `delay` keeps neighbours from moving in step. */
export function PhotoLoading({ className, delay = 0 }: { className?: string; delay?: number }) {
  return (
    <span className={cn("print-bed block aspect-[4/3] w-full", className)} style={late(delay)} aria-hidden="true">
      <span className="print-layers print-texture" />
      <span className="print-head" />
    </span>
  );
}

/** The same shape as Sleeve, so nothing moves when the product arrives. */
export function SleeveLoading({ delay }: { delay?: number }) {
  return (
    <div className="flex w-full overflow-hidden" aria-hidden="true">
      <span className="w-7 shrink-0 border-r border-white/10 bg-card md:w-9" />
      <PhotoLoading className="min-w-0 flex-1" delay={delay} />
    </div>
  );
}

/** Stands in for a line of text. Give it a height and a width. */
export const LineLoading = ({ className }: { className?: string }) => <span className={cn("block bg-secondary", className)} aria-hidden="true" />;

/** Rows of a list or table that is on its way. */
export function RowsLoading({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div className="panel ruled" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 p-4" aria-hidden="true">
          <PhotoLoading className="w-14 flex-none" delay={i * 0.25} />
          <span className="flex-1 space-y-2">
            <LineLoading className="h-4 w-2/5" />
            <LineLoading className="h-3 w-1/4" />
          </span>
          <LineLoading className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
