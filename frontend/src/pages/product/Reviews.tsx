import { useEffect, useRef, useState } from "react";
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
import { useReviewPages, useReviews, type ReviewQuery } from "./productApi";
import { REVIEW_SORTS, type Review, type ReviewList } from "./productState";

const count = new Intl.NumberFormat("en-PH");
const FIRST: ReviewQuery = { rating: null, sort: "newest" };

/** Figma's review card: initials, name, Verified purchase, the stars and title, then the text. "Helpful" has no API yet. */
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
        {formatDate(review.createdAt)} · {review.variantName}
      </p>
      {review.body && <p className="whitespace-pre-line type-body-s text-text-secondary">{review.body}</p>}
    </article>
  );
}

/**
 * Figma's "Customer reviews": the average, the stars, "2,341 global ratings" and a bar for each star. With `onSelect`
 * the bars are buttons that show only that many stars (pressing the chosen one again shows all).
 */
export function RatingSummary({ summary, selected = null, onSelect }: { summary: ReviewList["summary"]; selected?: number | null; onSelect?: (stars: number | null) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="type-display-m text-text-primary">{summary.avg.toFixed(1)}</span>
        <span className="flex flex-col gap-0.5">
          <Rating value={summary.avg} stars />
          <span className="type-body-xs text-text-secondary">
            {count.format(summary.count)} global {summary.count === 1 ? "rating" : "ratings"}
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

function NoReviews() {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-bg-subtle p-5">
      <p className="type-label-m text-text-primary">No reviews yet</p>
      <p className="type-body-s text-text-secondary">Reviews come from shoppers who bought this item.</p>
    </div>
  );
}

function ReviewsLoading() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <span className="sr-only">Loading reviews…</span>
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-36 rounded-xl" />
      ))}
    </div>
  );
}

function ReviewsError({ onRetry }: { onRetry: () => void }) {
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
  return useReviews(productId, FIRST, 1);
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

/**
 * Every review: the bars filter by stars, Sort orders them, 10 at a time. Desktop pages through them with numbers;
 * phones add the next 10 under the others ("Show more reviews"). The choices aren't in the address: they only matter
 * while reading this product.
 */
export function AllReviews({ productId, paged }: { productId: string; paged: boolean }) {
  const [query, setQuery] = useState<ReviewQuery>(FIRST);
  const [page, setPage] = useState(1);
  const [upTo, setUpTo] = useState(1);
  const single = useReviews(productId, query, paged ? page : 1);
  const pages = useReviewPages(productId, query, paged ? 0 : upTo);
  const data = single.data;
  const items = paged ? (data?.items ?? []) : pages.flatMap((p) => p.data?.items ?? []);
  const loadingMore = !paged && pages.slice(1).some((p) => p.isPending);
  const failedPages = paged ? [] : pages.slice(1).filter((p) => p.isError);
  const updating = single.isPlaceholderData || (!paged && pages.some((p) => p.isPlaceholderData));

  const change = (next: Partial<ReviewQuery>) => {
    setQuery((q) => ({ ...q, ...next }));
    setPage(1);
    setUpTo(1);
  };

  // After a page number, continue from the top of the reviews (keyboard and screen) instead of the bottom of the old page.
  const top = useRef<HTMLHeadingElement>(null);
  const jumped = useRef(false);
  useEffect(() => {
    if (!jumped.current) return;
    jumped.current = false;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }, [page]);

  if (single.isError && !data) return <ReviewsError onRetry={() => void single.refetch()} />;
  if (!data) return <ReviewsLoading />;
  if (data.summary.count === 0) return <NoReviews />;

  // Desktop: the first heading of the Reviews tab; phones: under the Reviews section's own heading.
  const Heading = paged ? "h2" : "h3";
  const shownText = query.rating ? `${count.format(data.totalItems)} ${query.rating}-star ${data.totalItems === 1 ? "review" : "reviews"}` : `${count.format(data.totalItems)} ${data.totalItems === 1 ? "review" : "reviews"}`;
  return (
    <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-12">
      <RatingSummary summary={data.summary} selected={query.rating} onSelect={(rating) => change({ rating })} />
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading ref={top} tabIndex={-1} className="scroll-mt-24 type-heading-h5 text-text-primary outline-none" aria-live="polite">
            {shownText}
          </Heading>
          <div className="flex items-center gap-2">
            {query.rating && (
              <Chip selected icon="x" aria-label={`Remove filter: ${query.rating} star`} onClick={() => change({ rating: null })}>
                {query.rating} star
              </Chip>
            )}
            <SortMenu look={paged ? "desktop" : "toolbar"} value={query.sort} options={REVIEW_SORTS} onChange={(sort) => change({ sort })} />
          </div>
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-bg-subtle p-5">
            <p className="type-body-s text-text-secondary">No {query.rating}-star reviews right now.</p>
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
            page={Math.min(page, Math.max(1, data.totalPages))}
            totalPages={data.totalPages}
            onSelect={(p) => {
              jumped.current = true;
              setPage(p);
            }}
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
                upTo < data.totalPages && (
                  <Button variant="outline" size="l" fullWidth aria-disabled={loadingMore || undefined} onClick={() => !loadingMore && setUpTo(upTo + 1)}>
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
