import type { WishlistItem } from "@/catalog/useWishlist";
import { peso } from "@/lib/money";

/** The items still saved: pressing a heart takes its card off at once (the saved ids change before the server answers). */
export function visibleItems(items: WishlistItem[], savedIds: string[] | undefined): WishlistItem[] {
  if (!savedIds) return items;
  const saved = new Set(savedIds);
  return items.filter((i) => saved.has(i.productId));
}

export const itemCount = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

/** Desktop's line under "Wishlist". It follows the email switch: the promise is only made while the emails are on. */
export const wishlistSubtitle = (count: number, priceDropEmails: boolean | undefined) => (priceDropEmails ? `${itemCount(count)} · we'll tell you when prices drop` : itemCount(count));

type Dropped = WishlistItem & { priceDrop: NonNullable<WishlistItem["priceDrop"]> };
const isDropped = (i: WishlistItem): i is Dropped => i.priceDrop !== null;

export type DropLine = { id: string; title: string; now: string; was: string };
export type DropBanner = {
  /** Saved items cheaper than when they were saved. */
  count: number;
  /** The 2 biggest peso savings, named. */
  lines: DropLine[];
  /** The others ("and 1 more item"). */
  more: number;
  /** The soonest end among those items' deals (ms), or null when none of the drops is a deal with an end. */
  endsAt: number | null;
  /** How many of those deals have an end ("Deal ends" or "Deals end"). */
  ending: number;
};

/**
 * The violet price-drop banner, from the items on the page (a removed item leaves it at once). It names the 2 biggest
 * savings in pesos (a tie keeps the list's order, newest saved first) and counts the rest.
 */
export function dropBanner(items: WishlistItem[]): DropBanner | null {
  const dropped = items.filter(isDropped);
  if (dropped.length === 0) return null;
  const biggest = [...dropped].sort((a, b) => b.priceDrop.savingsCentavos - a.priceDrop.savingsCentavos).slice(0, 2);
  const ends = dropped.flatMap((i) => (i.card?.saleEndsAt ? [Date.parse(i.card.saleEndsAt)] : [])).filter((t) => !Number.isNaN(t));
  return {
    count: dropped.length,
    lines: biggest.map((i) => ({ id: i.productId, title: i.title, now: peso(i.priceDrop.nowCentavos), was: peso(i.priceDrop.wasCentavos) })),
    more: dropped.length - biggest.length,
    endsAt: ends.length > 0 ? Math.min(...ends) : null,
    ending: ends.length
  };
}

const two = (n: number) => String(n).padStart(2, "0");

/** "Deals end in 08h 42m" (Figma), "Deal ends in 2d 05h" from a day, "… in under a minute" at the end; null once over. */
export function dealsEndText(seconds: number, ending: number): string | null {
  if (seconds <= 0) return null;
  const lead = ending === 1 ? "Deal ends in" : "Deals end in";
  if (seconds < 60) return `${lead} under a minute`;
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days > 0 ? `${lead} ${days}d ${two(hours)}h` : `${lead} ${two(hours)}h ${two(minutes)}m`;
}
