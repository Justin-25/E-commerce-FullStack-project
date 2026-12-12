import { useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useCategories, type CategoryNode } from "@/catalog/useCategories";
import { CONTAINER } from "@/components/layout/links";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { CategoryFilter, DeliveryFilter, FilterGroup, PriceFilter, RatingFilter, SellerFilter } from "./Filters";
import { FiltersSheet } from "./FiltersSheet";
import { PAGED, ProductResults } from "./ProductResults";
import { useResultPages, type Facets } from "./searchApi";
import { ActiveChips, NoResults, SearchAiBand, SimilarNote } from "./SearchParts";
import { SortMenu } from "./SearchControls";
import { activeFilters, aiTopic, change, headingOf, nameFromSlug, parseSearch, searchHref, withoutFilters, type ActiveFilter, type SearchState } from "./searchState";

const count = new Intl.NumberFormat("en-PH");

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

  const { first } = useResultPages(state, paged);
  const data = first.data;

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
      {data && total > 0 && <SearchAiBand total={total} about={aiTopic(state, names.category)} />}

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
          <ProductResults
            state={state}
            paged={paged}
            hrefFor={(page) => searchHref({ ...state, page })}
            onPageLink={() => (focusHeading.current = true)}
            empty={<NoResults q={state.q} headingLevel={2} onClearFilters={clear} />}
          />
        </section>
      </div>
    </div>
  );
}
