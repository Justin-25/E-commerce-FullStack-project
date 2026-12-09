import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ProductCard } from "@/components/catalog/ProductCard";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { cn } from "@/lib/cn";
import { Reveal } from "@/lib/motion";
import { stagger } from "@/lib/motionUtils";
import { useResultPages } from "./searchApi";
import { LoadingGrid } from "./SearchParts";
import type { SearchState } from "./searchState";

const count = new Intl.NumberFormat("en-PH");
/** Tablets and up page through results with numbers; phones add pages under each other with "Load more" (Figma). */
export const PAGED = "(min-width: 48rem)";

/**
 * The product grid with its page numbers (tablets and up) or "Load more" (phones), the loading cards, the error with
 * Try again and, when nothing matches, `empty`. Used by the Search page and a store's All products tab.
 */
export function ProductResults({
  state,
  paged,
  hrefFor,
  empty,
  onPageLink
}: {
  state: SearchState;
  paged: boolean;
  /** The address of a page of these results. */
  hrefFor: (page: number) => string;
  empty: ReactNode;
  /** A page number was pressed (the page then moves the keyboard to its heading). */
  onPageLink?: () => void;
}) {
  const navigate = useNavigate();
  const { first, single, items, loadingMore, failedPages, updating } = useResultPages(state, paged);
  const data = first.data;
  const total = data?.totalItems ?? 0;

  // After "Load more", the keyboard continues from the first new product (not from the button under them).
  const list = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || items.length <= from) return;
    focusFrom.current = null;
    list.current?.children[from]?.querySelector<HTMLAnchorElement>("h3 a")?.focus();
  }, [items.length]);

  // A page number past the end (an old link, fewer results since): show the last page instead of an empty one.
  const lastPage = single.data?.totalPages ?? 0;
  const pastTheEnd = paged && !single.isPlaceholderData && lastPage > 0 && state.page > lastPage;
  const showLastPage = useEffectEvent(() => void navigate(hrefFor(lastPage), { replace: true }));
  useEffect(() => {
    if (pastTheEnd) showLastPage();
  }, [pastTheEnd, lastPage]);

  return (
    <>
      {first.isError && !data ? (
        <Alert
          tone="danger"
          title="We couldn't load these results"
          action={
            <Button variant="outline" size="s" onClick={() => void first.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </Alert>
      ) : !data ? (
        <LoadingGrid />
      ) : total === 0 ? (
        empty
      ) : (
        <ul
          ref={list}
          aria-busy={updating || undefined}
          className={cn(
            "grid grid-cols-2 gap-x-3 gap-y-6 transition-opacity duration-150 ease-vendora md:grid-cols-3 md:gap-x-4 md:gap-y-8 lg:grid-cols-4",
            updating && "opacity-60"
          )}
        >
          {items.map((card, i) => (
            <Reveal as="li" key={card.id} delay={stagger(i % 4)} className="flex">
              <ProductCard card={card} size="auto" />
            </Reveal>
          ))}
        </ul>
      )}

      {data && total > 0 && paged && <Pagination page={Math.min(state.page, data.totalPages)} totalPages={data.totalPages} hrefFor={hrefFor} onNavigate={onPageLink} />}
      {data && total > 0 && !paged && (
        <div className="flex flex-col items-center gap-3">
          <p className="type-body-s text-text-secondary">
            Showing {count.format(items.length)} of {count.format(total)}
          </p>
          {failedPages.length > 0 ? (
            <>
              <p className="type-body-s text-text-danger">More results couldn&apos;t load. Check your connection and try again.</p>
              <Button variant="outline" size="l" fullWidth onClick={() => failedPages.forEach((p) => void p.refetch())}>
                Try again
              </Button>
            </>
          ) : (
            state.page < data.totalPages && (
              // Not disabled while loading (a disabled button drops the keyboard focus); it just ignores presses.
              <Button
                variant="outline"
                size="l"
                fullWidth
                aria-disabled={loadingMore || undefined}
                onClick={() => {
                  if (loadingMore) return;
                  focusFrom.current = items.length;
                  // The address remembers how many pages are open, so Back from a product shows the same list.
                  void navigate(hrefFor(state.page + 1), { replace: true, preventScrollReset: true });
                }}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </Button>
            )
          )}
        </div>
      )}
    </>
  );
}
