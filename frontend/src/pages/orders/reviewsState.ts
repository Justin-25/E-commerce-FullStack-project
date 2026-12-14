import { ApiError } from "@/api/client";
import type { components } from "@/api/schema";
import { formatDay } from "@/lib/time";
import type { Order, OrderPackage } from "@/pages/checkout/checkoutApi";

// F4d-1: writing, editing and deleting your reviews from an order (Figma "Write a Review — Desktop / Mobile", script 05).
// The rules are the API's (backend reviews.schemas.ts / reviews.service.ts): 1 to 5 stars, an optional title (120) and
// text (2,000), trimmed, empty = none; one review per item bought, once its package is delivered.

export type MyReview = components["schemas"]["MyReview"];
export type OrderItem = NonNullable<OrderPackage["items"]>[number];

/** Figma: the word beside the stars; [0] before any star is chosen. */
export const STAR_WORDS = ["Tap a star to rate", "Poor", "Fair", "Good", "Very good", "Excellent"] as const;
export const REVIEW_TITLE_MAX = 120;
export const REVIEW_BODY_MAX = 2000;

/** "Maria S.": how the product page names a reviewer (the API's shortName: first name and the next word's initial). */
export function shortName(fullName: string): string {
  const [first, second] = fullName.trim().split(/\s+/);
  if (!first) return "Vendora shopper";
  return second ? `${first} ${second.charAt(0).toUpperCase()}.` : first;
}

/** Under the Modal's title (Figma): "Northbound Goods · Order #VD-19804 · delivered Nov 2". */
export function reviewSubtitle(order: Pick<Order, "number">, pkg: OrderPackage, now = new Date()): string {
  const parts = [pkg.store?.name, `Order #${order.number}`];
  if (pkg.deliveredAt) parts.push(`delivered ${formatDay(pkg.deliveredAt, now)}`);
  return parts.filter(Boolean).join(" · ");
}

/** The items of a package that can still be reviewed (delivered, no review yet). */
export const itemsToReview = (pkg: OrderPackage): OrderItem[] => (pkg.items ?? []).filter((i) => i.canReview);

/** "Write a review" on Your orders opens the first package with something still to review (one package per Modal). */
export const packageToReview = (order: Order): OrderPackage | null => order.packages.find((p) => itemsToReview(p).length > 0) ?? null;

/** What the form holds for one item. 0 stars = not rated (skipped on Submit). */
export type Draft = { rating: number; title: string; body: string };
export const draftOf = (review: MyReview | null | undefined): Draft => ({ rating: review?.rating ?? 0, title: review?.title ?? "", body: review?.body ?? "" });

/** A new review as sent: the text trimmed, empty = none (a star rating alone is a review). */
export const newReview = (orderItemId: string, d: Draft) => ({ orderItemId, rating: d.rating, title: d.title.trim() || null, body: d.body.trim() || null });

/** Editing sends only what changed (the API's allow-list); null = nothing changed, so there's nothing to ask. */
export function reviewChanges(review: MyReview, d: Draft): { rating?: number; title?: string | null; body?: string | null } | null {
  const title = d.title.trim() || null;
  const body = d.body.trim() || null;
  const out: { rating?: number; title?: string | null; body?: string | null } = {};
  if (d.rating !== review.rating) out.rating = d.rating;
  if (title !== review.title) out.title = title;
  if (body !== review.body) out.body = body;
  return Object.keys(out).length > 0 ? out : null;
}

export type ReviewField = "rating" | "title" | "body";
/** Why one review wasn't saved: next to its fields (project rule), or one line for the item. */
export type ReviewProblem = { fields: Partial<Record<ReviewField, string>>; message: string | null };

export function reviewProblem(err: unknown): ReviewProblem {
  if (!(err instanceof ApiError)) return { fields: {}, message: "Something went wrong. Please try again." };
  const fields: Partial<Record<ReviewField, string>> = {};
  if (err.status === 400) for (const f of err.fields) if (f.path === "rating" || f.path === "title" || f.path === "body") fields[f.path] = f.message;
  return Object.keys(fields).length > 0 ? { fields, message: null } : { fields, message: err.message };
}

/** The Modal after Submit review (Figma's note: it's shown as "Maria S." with a Verified purchase badge). */
export function thanksText(count: number, name: string): { title: string; description: string } {
  return count === 1
    ? { title: "Thanks for your review!", description: `It's on the product page as “${name}” with a Verified purchase badge. You can edit or delete it from your order any time.` }
    : { title: `Thanks for your ${count} reviews!`, description: `They're on the product pages as “${name}” with a Verified purchase badge. You can edit or delete them from your order any time.` };
}

/** The buttons focus can go back to after a Modal closes. */
export const writeButtonId = (scope: string) => `write-review-${scope}`;
export const editButtonId = (itemId: string) => `edit-review-${itemId}`;
