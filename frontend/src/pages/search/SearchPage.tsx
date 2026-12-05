import { useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useCategories, type CategoryNode } from "@/catalog/useCategories";
import { ProductCard } from "@/components/catalog/ProductCard";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { cn } from "@/lib/cn";
import { Reveal } from "@/lib/motion";
import { stagger } from "@/lib/motionUtils";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { CategoryFilter, DeliveryFilter, FilterGroup, PriceFilter, RatingFilter, SellerFilter } from "./Filters";
import { FiltersSheet } from "./FiltersSheet";
import { useSearch, useSearchPages, type Facets } from "./searchApi";
import { ActiveChips, LoadingGrid, NoResults, SearchAiBand, SimilarNote } from "./SearchParts";
import { SortMenu } from "./SearchControls";
import { activeFilters, change, headingOf, nameFromSlug, parseSearch, searchHref, withoutFilters, type ActiveFilter, type SearchState } from "./searchState";

const count = new Intl.NumberFormat("en-PH");
/** Tablets and up page through results with numbers; phones add pages under each other with "Load more" (Figma). */
const PAGED = "(min-width: 48rem)";

function namesFrom(tree: CategoryNode[] | undefined, facets: Facets | undefined) {
  const categories = new Map<string, string>();
  const walk = (nodes: { slug: string; name: string; children: unknown[] }[]) =>
    nodes.forEach((n) => {
      categories.set(n.slug, n.name);
      walk(n.children as typeof nodes);
    });
  walk(facets?.categories ?? []);
  walk(tree ?? []);
  const stores = new Map((facets?.stores.items ?? []).map((s) => [s.slug, s.name]));
  return {
    category: (slug: string) => categories.get(slug) ?? nameFromSlug(slug),
    store: (slug: string) => stores.get(slug) ?? nameFromSlug(slug)
  };
}

/**
 * /search (Figma "Search Results": desktop 1440, tablet 768, phone 390). Every choice lives in the address
 * (searchState.ts), so header links, Back, reloads and shared links all show the same results. One GET /products per
 * set of choices, cached a minute. Desktop: filter panel on the left, page numbers. Phones and tablets: a Filters sheet
 * and a Sort menu; phones "Load more", tablets page numbers.
 */
export default function SearchPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const state = useMemo(() => parseSearch(params), [params]);
  const paged = useMediaQuery(PAGED);

  const single = useSearch(state, state.page, paged);
  // Phones show pages 1 to ?page=N, but never more than exist: ?page=50 on a 3-page search asks for 3, not 50.
  const firstPage = useSearch(state, 1, !paged);
  const pages = useSearchPages(state, Math.max(1, Math.min(state.page, firstPage.data?.totalPages ?? 1)), !paged);
  const first = paged ? single : pages[0]!;
  const data = first.data;
  const items = paged ? (single.data?.items ?? []) : pages.flatMap((p) => p.data?.items ?? []);
  const loadingMore = !paged && pages.slice(1).some((p) => p.isPending);
  const failedPages = paged ? [] : pages.slice(1).filter((p) => p.isError);
  const updating = paged ? single.isPlaceholderData : pages.some((p) => p.isPlaceholderData);

  const tree = useCategories().data;
  const names = namesFrom(tree, data?.facets);
  const chips = activeFilters(state, names);
  const heading = headingOf(state, names.category);
  const total = data?.totalItems ?? 0;
  const resultsText = `${count.format(total)} ${total === 1 ? "result" : "results"}`;

  // Filter and sort changes keep the scroll position (the panel stays where the hand is); page numbers start at the top.
  // flushSync: the ticked box shows at once (a navigation is otherwise a low-priority update that can lag a click).
  const go = (next: SearchState) => void navigate(searchHref(next), { preventScrollReset: true, flushSync: true });
  const remove = (chip: ActiveFilter) => go(chip.without);
  const clear = () => go(withoutFilters(state));

  // After a page number, the keyboard continues from the results' heading instead of the bottom of the old page.
  const heading1 = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useEffect(() => {
    if (focusHeading.current) heading1.current?.focus({ preventScroll: true });
    focusHeading.current = false;
  }, [state.page]);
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
  useEffect(() => {
    if (pastTheEnd) void navigate(searchHref({ ...state, page: lastPage }), { replace: true });
  }, [pastTheEnd, lastPage, state, navigate]);

  const noMatchAtAll = data !== undefined && total === 0 && chips.length === 0;
  const breadcrumbs = state.q ? [{ label: "Home", to: "/" }, { label: "Search", to: "/search" }, { label: `“${state.q}”` }] : [{ label: "Home", to: "/" }, { label: heading }];

  if (noMatchAtAll && !first.isPlaceholderData) {
    return (
      <div className={cn(CONTAINER, "flex flex-col gap-6 pb-16 pt-4 lg:pt-6")}>
        <title>{`No results for “${state.q || "your search"}” · Vendora`}</title>
        <Breadcrumbs items={breadcrumbs} />
        <NoResults q={state.q} headingLevel={1} />
      </div>
    );
  }

  return (
    <div className={cn(CONTAINER, "flex flex-col gap-5 pb-16 pt-4 lg:gap-6 lg:pt-6")}>
      <title>{`${heading} · Vendora`}</title>
      <Breadcrumbs items={breadcrumbs} />

      {/* The heading: shown on desktop with the count and Sort; phones and tablets have the toolbar instead (Figma). */}
      <div className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 ref={heading1} tabIndex={-1} className="type-heading-h1 text-text-primary outline-none max-lg:sr-only">
            {heading}
          </h1>
          <p role="status" className="type-body-s text-text-secondary max-lg:hidden">
            {data ? `${resultsText} from ${count.format(data.sellerCount)} verified ${data.sellerCount === 1 ? "seller" : "sellers"}` : ""}
          </p>
        </div>
        <div className="max-lg:hidden">
          <SortMenu look="desktop" sort={state.sort} onChange={(sort) => go(change(state, { sort }))} />
        </div>
      </div>

      <div className="-mx-4 -mt-5 flex flex-wrap items-center gap-2 border-b border-border-default px-4 pb-4 md:-mx-6 md:px-6 lg:hidden">
        <FiltersSheet state={state} active={chips.length} onApply={(next) => void navigate(searchHref(next))} />
        <SortMenu look="toolbar" sort={state.sort} onChange={(sort) => go(change(state, { sort }))} />
        <p role="status" className="ml-auto whitespace-nowrap type-body-s text-text-secondary">
          {data ? resultsText : ""}
        </p>
      </div>
      <ActiveChips chips={chips} onRemove={remove} scroll className="lg:hidden" />

      {data?.matchMode === "similar" && state.q && <SimilarNote q={state.q} />}
      {data && total > 0 && <SearchAiBand total={total} />}

      <div className="grid gap-8 lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside aria-label="Filters" className="max-lg:hidden">
          <div className="flex items-center justify-between pb-4">
            <h2 className="type-heading-h4 text-text-primary">Filters</h2>
            {chips.length > 0 && (
              <button type="button" onClick={clear} className="rounded-sm type-label-s text-text-secondary hover:underline">
                Clear all
              </button>
            )}
          </div>
          <FilterGroup title="Category" foldable>
            <CategoryFilter state={state} onChange={go} facets={data?.facets} />
          </FilterGroup>
          <FilterGroup title="Price" foldable>
            {/* Keyed by the price, so the boxes show a price chosen elsewhere (a chip removed, Clear all). */}
            <PriceFilter key={`${state.min}-${state.max}`} state={state} onChange={go} facets={data?.facets} />
          </FilterGroup>
          <FilterGroup title="Customer rating" foldable>
            <RatingFilter state={state} onChange={go} />
          </FilterGroup>
          <FilterGroup title="Seller" foldable>
            <SellerFilter state={state} onChange={go} facets={data?.facets} />
          </FilterGroup>
          <FilterGroup title="Delivery" foldable>
            <DeliveryFilter state={state} onChange={go} />
          </FilterGroup>
        </aside>

        <section aria-label="Results" className="flex min-w-0 flex-col gap-6 lg:gap-8">
          <ActiveChips chips={chips} onRemove={remove} onClear={clear} className="max-lg:hidden" />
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
            <NoResults q={state.q} headingLevel={2} onClearFilters={clear} />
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
                <Reveal as="li" key={card.id} delay={stagger(i % 4)}>
                  <ProductCard card={card} size="auto" />
                </Reveal>
              ))}
            </ul>
          )}

          {data && total > 0 && paged && (
            <Pagination
              page={Math.min(state.page, data.totalPages)}
              totalPages={data.totalPages}
              hrefFor={(page) => searchHref({ ...state, page })}
              onNavigate={() => (focusHeading.current = true)}
            />
          )}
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
                      void navigate(searchHref({ ...state, page: state.page + 1 }), { replace: true, preventScrollReset: true });
                    }}
                  >
                    {loadingMore ? "Loading…" : "Load more"}
                  </Button>
                )
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
