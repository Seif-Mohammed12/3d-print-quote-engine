import { useRef, useState, type ImgHTMLAttributes } from "react";
import { photoSrcSet } from "@/lib/photo-url";
import { cn } from "@/lib/utils";

/** Product photos are framed 4:3, the shape almost all of them are shot in. */
const FRAME_RATIO = 4 / 3;
/** A photo this close to 4:3 simply fills the frame; the sliver lost at the edge isn't noticeable. */
const CLOSE_ENOUGH = 0.06;

type Fit = "fill" | "wide" | "tall";

function fitOf(img: HTMLImageElement): Fit {
  const ratio = img.naturalWidth / img.naturalHeight / FRAME_RATIO;
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) <= CLOSE_ENOUGH) return "fill";
  return ratio > 1 ? "wide" : "tall";
}

/** Only the two edges that meet the backdrop fade, so there's no seam between photo and fill. */
const FIT_CLASS: Record<Fit, string> = {
  fill: "h-full w-full object-cover",
  wide: "h-auto w-full [mask-image:linear-gradient(to_bottom,transparent,black_9%,black_91%,transparent)]",
  tall: "h-full w-auto [mask-image:linear-gradient(to_right,transparent,black_9%,black_91%,transparent)]",
};

/**
 * The backdrop: each half of the frame shows only the outer 4% of the photo on that side, stretched.
 * Using just the edge carries on the wall or table without smearing the product itself.
 */
const EDGES = {
  wide: [
    { half: "inset-x-0 top-0 h-1/2", strip: "left-0 top-0 h-[2500%] w-full" },
    { half: "inset-x-0 bottom-0 h-1/2", strip: "bottom-0 left-0 h-[2500%] w-full" },
  ],
  tall: [
    { half: "inset-y-0 left-0 w-1/2", strip: "left-0 top-0 h-full w-[2500%]" },
    { half: "inset-y-0 right-0 w-1/2", strip: "right-0 top-0 h-full w-[2500%]" },
  ],
};

type ProductPhotoProps = {
  src: string;
  alt: string;
  loading?: "eager" | "lazy";
  /** How wide the photo shows on screen, so the browser fetches a file of about that size. */
  sizes?: string;
  className?: string;
};

type LoadedPhoto = { src: string; file: string; fit: Fit };

/** Photos already shown on this visit, in whatever size was fetched, to stand in for a bigger one. */
const seen = new Map<string, LoadedPhoto>();

/** A photo that arrives faster than this just appears. */
const QUICK_MS = 150;

function PhotoLayer({ fit, className, ...img }: ImgHTMLAttributes<HTMLImageElement> & { fit: Fit | null }) {
  return (
    <>
      {fit === "wide" || fit === "tall" ? (
        <span className="absolute inset-0 scale-110 blur-md" aria-hidden="true">
          {EDGES[fit].map(({ half, strip }) => (
            <span key={half} className={cn("absolute overflow-hidden", half)}>
              <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" className={cn("absolute max-w-none object-fill", strip)} />
            </span>
          ))}
        </span>
      ) : null}
      {/* Absolute, so the photo's own pixel size can never widen the grid it sits in. */}
      <img {...img} className={cn("absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2", fit ? FIT_CLASS[fit] : "h-full w-full object-contain", className)} />
    </>
  );
}

/**
 * A product photo shown whole, never cropped to fit. Place it in a 4:3 box.
 * Wide or tall photos keep their shape: the photo's own background, stretched and softened,
 * carries on into the space around them so the frame has no empty bars.
 *
 * While it downloads, the frame shows the same photo in a size already fetched, else the photo that was
 * there before, else bare print layers. A photo that took a moment is then printed in from the bottom up.
 */
export default function ProductPhoto({ src, alt, loading = "lazy", sizes = "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw", className }: ProductPhotoProps) {
  // Remember which photo was loaded, so a new one never borrows the last one's shape.
  const [shown, setShown] = useState<LoadedPhoto | null>(null);
  // What the new photo is being printed over, until it has covered it.
  const [printing, setPrinting] = useState<{ src: string; over: LoadedPhoto | null } | null>(null);
  // If a resized copy can't be loaded, show the original photo instead of a broken one.
  const [failed, setFailed] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const request = useRef({ src: "", at: 0 });
  if (request.current.src !== src) request.current = { src, at: performance.now() };

  // The backdrop uses the very same file as the photo, so it never has to wait for its own.
  const file = { srcSet: failed === src ? undefined : photoSrcSet(src), sizes, src };
  const fit = shown?.src === src ? shown.fit : null;
  const isPrinting = printing?.src === src;
  const under = isPrinting ? printing.over : fit ? null : seen.get(src) ?? shown;

  const onLoad = (img: HTMLImageElement) => {
    const loaded = { src, file: img.currentSrc || src, fit: fitOf(img) };
    const waited = performance.now() - request.current.at > QUICK_MS;
    if (!fit && !seen.has(src) && waited) setPrinting({ src, over: shown });
    seen.set(src, loaded);
    setShown(loaded);
  };

  return (
    <span data-photo="" className={cn("relative block h-full w-full overflow-hidden", className)}>
      {under ? (
        <span className="absolute inset-0" aria-hidden="true">
          <PhotoLayer src={under.file} alt="" fit={under.fit} decoding="sync" />
        </span>
      ) : (!fit && broken !== src) || isPrinting ? (
        <span className="print-texture absolute inset-0" aria-hidden="true" />
      ) : null}
      <span key={src} className={cn("absolute inset-0", isPrinting && "print-in")} onAnimationEnd={() => setPrinting(null)}>
        <PhotoLayer
          {...file}
          alt={alt}
          fit={fit}
          loading={loading}
          decoding="async"
          onError={() => (file.srcSet ? setFailed(src) : setBroken(src))}
          onLoad={(e) => onLoad(e.currentTarget)}
          className={fit || broken === src ? undefined : "opacity-0"}
        />
      </span>
    </span>
  );
}
