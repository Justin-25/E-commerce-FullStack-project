import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Pagination } from "@/components/ui/Pagination";
import { Rating } from "@/components/ui/Rating";
import { Skeleton } from "@/components/ui/Skeleton";
import { SortMenu } from "@/components/ui/SortMenu";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/time";
import { FIRST, useReviewPages, useReviews, type ReviewQuery, type ReviewSource } from "./productApi";
import { REVIEW_SORTS, type Review, type ReviewList } from "./productState";

const count = new Intl.NumberFormat("en-PH");

/**
 * Figma's review card: initials, name, Verified purchase, the stars and title, then the text. "Helpful" has no API yet.
 * A store's reviews also name the product (a link while its page can still be opened).
 */
export function ReviewCard({ review }: { review: Review }) {
  return (
    <article className="flex flex-col gap-3 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default">
      <div className="flex flex-wrap items-center gap-2.5">
        <Avatar name={review.author} size="s" tone="muted" />
        <span className="type-label-s text-text-primary">{review.author}</span>
        <Badge variant="success">Verified purchase</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Rating value={review.rating} stars />
        {review.title && <p className="type-label-m text-text-primary">{review.title}</p>}
      </div>
      {/* Not in Figma: when it was written and which option was bought (proposed for F3d's design update). */}
      <p className="-mt-1.5 type-body-xs text-text-muted">
        {formatDate(review.createdAt)} ·{" "}
        {review.product ? (
          <>
            {review.product.available ? (
              <Link to={`/products/${review.product.id}`} className="rounded-sm text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
                {review.product.title}
              </Link>
            ) : (
              review.product.title
            )}{" "}
            ({review.variantName})
          </>
        ) : (
          review.variantName
        )}
      </p>
      {review.body && <p className="whitespace-pre-line type-body-s text-text-secondary">{review.body}</p>}
    </article>
  );
}

/**
 * Figma's "Customer reviews": the average, the stars, "2,341 global ratings" ("12,841 store ratings" on a store) and a
 * bar for each star. With `onSelect` the bars are buttons that show only that many stars (pressing the chosen one again
 * shows all).
 */
export function RatingSummary({
  summary,
  noun = "global",
  selected = null,
  onSelect
}: {
  summary: ReviewList["summary"];
  noun?: "global" | "store";
  selected?: number | null;
  onSelect?: (stars: number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="type-display-m text-text-primary">{summary.avg.toFixed(1)}</span>
        <span className="flex flex-col gap-0.5">
          <Rating value={summary.avg} stars />
          <span className="type-body-xs text-text-secondary">
            {count.format(summary.count)} {noun} {summary.count === 1 ? "rating" : "ratings"}
          </span>
        </span>
      </div>
      <ul aria-label={onSelect ? "Show reviews with" : "Ratings by stars"} className="flex flex-col gap-1">
        {summary.stars.map((s) => {
          const content = (
            <>
              <span className="w-11 shrink-0 text-left type-body-xs text-text-secondary">{s.stars} star</span>
              <span aria-hidden className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-bg-muted">
                <span className="block h-full rounded-full bg-icon-rating" style={{ width: `${s.percent}%` }} />
              </span>
              <span className="w-10 shrink-0 text-right type-body-xs text-text-secondary">
                {s.percent}%<span className="sr-only"> of ratings</span>
              </span>
            </>
          );
          return (
            <li key={s.stars}>
              {onSelect ? (
                <button
                  type="button"
                  aria-pressed={selected === s.stars}
                  disabled={s.count === 0}
                  onClick={() => onSelect(selected === s.stars ? null : s.stars)}
                  className={cn(
                    "-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 hover:bg-bg-subtle disabled:pointer-events-none disabled:opacity-60",
                    selected === s.stars && "bg-bg-subtle inset-ring inset-ring-border-strong"
                  )}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-3 py-1.5">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function NoReviews({ of = "product" }: { of?: "product" | "store" }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-bg-subtle p-5">
      <p className="type-label-m text-text-primary">No reviews yet</p>
      <p className="type-body-s text-text-secondary">{of === "store" ? "Reviews come from shoppers who bought from this store." : "Reviews come from shoppers who bought this item."}</p>
    </div>
  );
}

export function ReviewsLoading() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <span className="sr-only">Loading reviews…</span>
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-36 rounded-xl" />
      ))}
    </div>
  );
}

export function ReviewsError({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert
      tone="danger"
      title="We couldn't load the reviews"
      action={
        <Button variant="outline" size="s" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      Check your connection and try again.
    </Alert>
  );
}

/** The Overview tab's reviews (Figma): the summary on the right and the two newest reviews under both columns. */
function useFirstReviews(productId: string) {
  return useReviews({ product: productId }, FIRST, 1);
}

export function OverviewSummary({ productId }: { productId: string }) {
  const reviews = useFirstReviews(productId);
  if (reviews.isError && !reviews.data) return <ReviewsError onRetry={() => void reviews.refetch()} />;
  if (!reviews.data) return <Skeleton className="h-52 rounded-xl" />;
  return reviews.data.summary.count > 0 ? <RatingSummary summary={reviews.data.summary} /> : <NoReviews />;
}

export function OverviewReviews({ productId, onSeeAll }: { productId: string; onSeeAll: () => void }) {
  const reviews = useFirstReviews(productId);
  const items = reviews.data?.items.slice(0, 2) ?? [];
  if (items.length === 0) return null;
  const total = reviews.data?.summary.count ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-5 lg:grid-cols-2">
        {items.map((r) => (
          <li key={r.id}>
            <ReviewCard review={r} />
          </li>
        ))}
      </ul>
      {total > items.length && (
        <button type="button" onClick={onSeeAll} className="self-start rounded-sm type-label-m text-text-primary hover:underline">
          See all {count.format(total)} reviews
        </button>
      )}
    </div>
  );
}

/** Every review's choices: only this many stars, the order, and the page (desktop) or how many pages are open (phones). */
export type ReviewView = ReviewQuery & { page: number };
/** How the choices changed: a star bar or Sort (starts again), a page number, "Show more reviews", or a page past the end. */
export type ReviewChange = "filter" | "page" | "more" | "fix";
const START: ReviewView = { ...FIRST, page: 1 };

/**
 * Every review: the bars filter by stars, Sort orders them, 10 at a time. Desktop pages through them with numbers;
 * phones add the next 10 under the others ("Show more reviews"). On the Product page the choices stay here (they only
 * matter while reading that product); the Store page passes `view` and `onChange` to keep them in the address.
 */
export function AllReviews({
  source,
  paged,
  view,
  onChange,
  headingLevel = paged ? 2 : 3
}: {
  source: ReviewSource;
  paged: boolean;
  view?: ReviewView;
  onChange?: (next: ReviewView, how: ReviewChange) => void;
  headingLevel?: 2 | 3;
}) {
  const [own, setOwn] = useState<ReviewView>(START);
  const current = view ?? own;
  const query: ReviewQuery = { rating: current.rating, sort: current.sort };
  const single = useReviews(source, query, paged ? current.page : 1);
  const data = single.data;
  // Phones open pages 1 to ?page=N, but never more than exist.
  const pages = useReviewPages(source, query, paged ? 0 : Math.max(1, Math.min(current.page, data?.totalPages || 1)));
  const items = paged ? (data?.items ?? []) : pages.flatMap((p) => p.data?.items ?? []);
  const loadingMore = !paged && pages.slice(1).some((p) => p.isPending);
  const failedPages = paged ? [] : pages.slice(1).filter((p) => p.isError);
  const updating = single.isPlaceholderData || (!paged && pages.some((p) => p.isPlaceholderData));

  const jumped = useRef(false);
  const set = (next: ReviewView, how: ReviewChange) => {
    jumped.current = how === "page";
    if (onChange) onChange(next, how);
    else setOwn(next);
  };
  const change = (next: Partial<ReviewQuery>) => set({ ...current, ...next, page: 1 }, "filter");

  // After a page number, continue from the top of the reviews (keyboard and screen) instead of the bottom of the old page.
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!jumped.current) return;
    jumped.current = false;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }, [current.page]);

  // A page past the end (an old link, reviews removed since): show the last page instead of an empty one.
  const lastPage = data?.totalPages ?? 0;
  const pastTheEnd = paged && data !== undefined && !single.isPlaceholderData && lastPage > 0 && current.page > lastPage;
  // (Only when the address holds the page; here the page can only run past the end if reviews were removed meanwhile.)
  const showLastPage = useEffectEvent(() => onChange?.({ ...current, page: lastPage }, "fix"));
  useEffect(() => {
    if (pastTheEnd) showLastPage();
  }, [pastTheEnd]);

  if (single.isError && !data) return <ReviewsError onRetry={() => void single.refetch()} />;
  if (!data) return <ReviewsLoading />;
  if (data.summary.count === 0) return <NoReviews of={"store" in source ? "store" : "product"} />;

  // Desktop product page: the first heading of the Reviews tab; phones: under the Reviews section's own heading.
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const shownText = current.rating ? `${count.format(data.totalItems)} ${current.rating}-star ${data.totalItems === 1 ? "review" : "reviews"}` : `${count.format(data.totalItems)} ${data.totalItems === 1 ? "review" : "reviews"}`;
  return (
    <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-12">
      <RatingSummary summary={data.summary} noun={"store" in source ? "store" : "global"} selected={current.rating} onSelect={(rating) => change({ rating })} />
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading ref={top} tabIndex={-1} className="scroll-mt-24 type-heading-h5 text-text-primary outline-none" aria-live="polite">
            {shownText}
          </Heading>
          <div className="flex items-center gap-2">
            {current.rating && (
              <Chip selected icon="x" aria-label={`Remove filter: ${current.rating} star`} onClick={() => change({ rating: null })}>
                {current.rating} star
              </Chip>
            )}
            <SortMenu look={paged ? "desktop" : "toolbar"} value={current.sort} options={REVIEW_SORTS} onChange={(sort) => change({ sort })} />
          </div>
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-bg-subtle p-5">
            <p className="type-body-s text-text-secondary">{current.rating ? `No ${current.rating}-star reviews right now.` : "No reviews on this page."}</p>
            <Button variant="outline" size="s" onClick={() => change({ rating: null })}>
              Show all reviews
            </Button>
          </div>
        ) : (
          <ul aria-busy={updating || undefined} className={cn("flex flex-col gap-4 transition-opacity duration-150 ease-vendora", updating && "opacity-60")}>
            {items.map((r) => (
              <li key={r.id}>
                <ReviewCard review={r} />
              </li>
            ))}
          </ul>
        )}
        {paged ? (
          <Pagination
            label="Review pages"
            page={Math.min(current.page, Math.max(1, data.totalPages))}
            totalPages={data.totalPages}
            onSelect={(p) => set({ ...current, page: p }, "page")}
          />
        ) : (
          items.length > 0 && (
            <div className="flex flex-col items-center gap-3">
              <p className="type-body-s text-text-secondary">
                Showing {count.format(items.length)} of {count.format(data.totalItems)}
              </p>
              {failedPages.length > 0 ? (
                <>
                  <p className="type-body-s text-text-danger">More reviews couldn&apos;t load. Check your connection and try again.</p>
                  <Button variant="outline" size="l" fullWidth onClick={() => failedPages.forEach((p) => void p.refetch())}>
                    Try again
                  </Button>
                </>
              ) : (
                pages.length < data.totalPages && (
                  <Button variant="outline" size="l" fullWidth aria-disabled={loadingMore || undefined} onClick={() => !loadingMore && set({ ...current, page: pages.length + 1 }, "more")}>
                    {loadingMore ? "Loading…" : "Show more reviews"}
                  </Button>
                )
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}
