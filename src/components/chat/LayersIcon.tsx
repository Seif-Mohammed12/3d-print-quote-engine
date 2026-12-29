/** Stacked print layers, the last one still going down in orange. */
export default function LayersIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <rect x="3" y="18" width="18" height="2.5" />
        <rect x="4.5" y="14" width="15" height="2.5" />
        <rect x="4.5" y="10" width="15" height="2.5" />
        <rect x="6.5" y="6" width="11" height="2.5" />
      </g>
      <rect x="6.5" y="2" width="6" height="2.5" className="fill-ink" />
    </svg>
  );
}
