import { encode } from "uqr";

/**
 * A QR code drawn on the page itself (Figma: 196px, radius 12). The text holds the authenticator secret, so it must never
 * go to a QR web service. Dark squares on white whatever the theme, with the quiet border scanners need.
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 2 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="size-49 shrink-0 rounded-lg border border-border-default bg-bg-page p-1.5 text-icon-primary">
      <path d={path} fill="currentColor" />
    </svg>
  );
}
