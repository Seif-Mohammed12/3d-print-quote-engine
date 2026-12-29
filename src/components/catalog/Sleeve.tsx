import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import ProductPhoto from "./ProductPhoto";

type SleeveProps = {
  src?: string;
  alt: string;
  catalogueNo: string;
  /** Plastic colour shown on the spine. Changing it wipes the spine to the new colour. */
  spineHex: string;
  spineLabel?: string;
  /** Listing mode: a quiet graphite spine with a few colour chips, a count of the rest, and the number. */
  spineColors?: string[];
  className?: string;
  loading?: "eager" | "lazy";
  /** See ProductPhoto. */
  sizes?: string;
  children?: ReactNode;
};

function readableOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "hsl(var(--foreground))";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#0E0E0F" : "#EDEAE4";
}

/** Up to five colours all get a chip; past that, four chips and a count. */
const MAX_CHIPS = 5;

function ListingSpine({ colors, catalogueNo }: { colors: string[]; catalogueNo: string }) {
  const chips = colors.length > MAX_CHIPS ? colors.slice(0, MAX_CHIPS - 1) : colors;
  const more = colors.length - chips.length;
  return (
    <div className="absolute inset-0 flex flex-col items-center gap-1.5 bg-card py-2.5">
      {/* On a very short sleeve, chips that don't fit wrap out of sight instead of touching the number. */}
      <div className="flex min-h-0 w-full flex-1 flex-col flex-wrap content-start gap-1 overflow-hidden">
        {chips.map((hex, i) => (
          <span key={`${hex}-${i}`} className="flex w-full justify-center">
            <span className="h-3 w-3 border border-white/20" style={{ background: hex }} />
          </span>
        ))}
        {more > 0 ? <span className="w-full text-center text-xs font-semibold leading-none text-muted-foreground">+{more}</span> : null}
      </div>
      <span className="shrink-0 rotate-180 whitespace-nowrap text-[13px] font-semibold tracking-[0.06em] text-foreground [writing-mode:vertical-rl]">
        {catalogueNo}
      </span>
    </div>
  );
}

/**
 * A record sleeve: the whole product photo at 4:3 with a spine on its left edge carrying the
 * catalogue number. The spine is the one moving part of the system.
 */
export default function Sleeve({
  src,
  alt,
  catalogueNo,
  spineHex,
  spineLabel,
  spineColors,
  className,
  loading = "lazy",
  sizes,
  children,
}: SleeveProps) {
  const [under, setUnder] = useState(spineHex);
  const current = useRef(spineHex);

  useEffect(() => {
    if (current.current === spineHex) return;
    const previous = current.current;
    current.current = spineHex;
    setUnder(previous);
  }, [spineHex]);

  return (
    <div className={cn("relative flex w-full overflow-hidden bg-black", className)}>
      <div className="relative w-7 shrink-0 border-r border-white/10 bg-card md:w-9" style={spineColors?.length ? undefined : { background: under }} aria-hidden="true">
        {spineColors?.length ? (
          <ListingSpine colors={spineColors} catalogueNo={catalogueNo} />
        ) : (
        <div
          key={spineHex}
          className="spine-wipe absolute inset-0 flex items-end justify-center pb-3"
          style={{ background: spineHex, color: readableOn(spineHex) }}
        >
          <span className="whitespace-nowrap text-xs font-semibold tracking-[0.06em] [writing-mode:vertical-rl] rotate-180 md:text-xs">
            {catalogueNo}
            {/* Phones are too short for the name; it shows beside the colour picker and in the buy bar. */}
            {spineLabel ? <span className="hidden md:inline"> · {spineLabel}</span> : null}
          </span>
        </div>
        )}
      </div>
      <div className="relative aspect-[4/3] min-w-0 flex-1">
        {src ? (
          <ProductPhoto src={src} alt={alt} loading={loading} sizes={sizes} />
        ) : (
          <div className="h-full w-full bg-card" aria-hidden="true" />
        )}
        {children}
      </div>
    </div>
  );
}
