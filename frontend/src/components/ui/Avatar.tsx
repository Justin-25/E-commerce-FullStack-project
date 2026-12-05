import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";

const SIZE = { s: "size-8 type-label-s", m: "size-10 type-label-m", l: "size-14 type-heading-h5" } as const;

// Navy for shoppers; Seller Center's avatar is orange and Admin's violet (Figma _dash.js). A tone, not extra classes:
// two background classes on one element don't reliably override each other.
const TONE = {
  inverse: "bg-bg-inverse text-text-inverse",
  accent: "bg-bg-accent text-text-on-accent",
  ai: "bg-bg-ai text-text-inverse",
  // A reviewer on the product page (Figma: grey circle, navy initials).
  muted: "bg-bg-muted text-text-primary"
} as const;

/** "Maria Santos" → "MS"; "SoundCraft Audio" → "SA"; one word → its first two letters. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}

/** Figma "Avatar": S 32, M 40, L 56 with initials. The name is in the text next to it, so this is decorative. */
export function Avatar({ name, src, size = "m", tone = "inverse", className }: { name: string; src?: string | null; size?: keyof typeof SIZE; tone?: keyof typeof TONE; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", SIZE[size], TONE[tone], className)}>
      {src ? <img src={src} alt="" className={SQUARE_PHOTO} /> : initials(name)}
    </span>
  );
}
