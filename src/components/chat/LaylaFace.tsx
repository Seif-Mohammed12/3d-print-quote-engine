/** Layers from the nozzle down; the `layer` number is the order they print in, bottom first. */
const LAYERS = [
  { x: 11, y: 0, width: 18, layer: 5 },
  { x: 5, y: 6.2, width: 30, layer: 4 },
  { x: 2, y: 12.4, width: 36, layer: 3 },
  { x: 2, y: 18.6, width: 36, layer: 2 },
  { x: 2, y: 24.8, width: 36, layer: 1, ink: true },
  { x: 2, y: 31, width: 36, layer: 0 },
];

/** Layla herself: a small figure made of print layers, one of them in the ink. */
export default function LaylaFace({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 36" className={`layla-face shrink-0 ${className}`} aria-hidden="true">
      {LAYERS.map(({ x, y, width, layer, ink }) => (
        <rect
          key={layer}
          x={x}
          y={y}
          width={width}
          height={5}
          className={`layla-layer ${ink ? "fill-ink" : "fill-foreground"}`}
          style={{ animationDelay: `${layer * 70}ms` }}
        />
      ))}
      <g className="layla-eyes">
        {/* Softer seams across the face, so the dark eyes read as eyes and not as gaps */}
        <g className="fill-foreground/80">
          <rect x={5} y={11.2} width={30} height={1.2} />
          <rect x={2} y={17.4} width={36} height={1.2} />
        </g>
        <g className="fill-background">
          <rect x={10.5} y={11} width={5.5} height={10} />
          <rect x={24} y={11} width={5.5} height={10} />
        </g>
      </g>
    </svg>
  );
}
