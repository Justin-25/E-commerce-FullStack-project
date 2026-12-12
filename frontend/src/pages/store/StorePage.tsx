import { Fragment, useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { useAssistant } from "@/app/assistantContext";
import { SectionHeader } from "@/components/catalog/CatalogParts";
import { ProductCard } from "@/components/catalog/ProductCard";
import { Icon } from "@/components/icons/Icon";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { cn } from "@/lib/cn";
import { Reveal } from "@/lib/motion";
import { stagger } from "@/lib/motionUtils";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { NotFoundView } from "@/pages/NotFoundPage";
import { FIRST, useReviews } from "@/pages/product/productApi";
import { AllReviews, NoReviews, RatingSummary, ReviewsError } from "@/pages/product/Reviews";
import { PAGED, ProductResults } from "@/pages/search/ProductResults";
import { useResultPages, useSearch } from "@/pages/search/searchApi";
import { SortMenu } from "@/pages/search/SearchControls";
import { useFollow, useStore } from "./storeApi";
import { aboutRows, chipsOf, isChosen, isStoreSlug, parseStoreView, storeHref, storeStats, toSearch, withTab, type Store, type StoreTab, type StoreView } from "./storeState";

const count = new Intl.NumberFormat("en-PH");

/**
 * /stores/:slug (Figma "Storefront": desktop 1440, phone 390). One GET /stores/{slug} for the header, chips and About;
 * the products are the normal search with store=<slug>, the reviews GET /stores/{slug}/reviews. The open tab and its
 * choices are in the address (storeState.ts).
 */
export default function StorePage() {
  const { slug = "" } = useParams();
  const valid = isStoreSlug(slug);
  const store = useStore(slug, valid);
  const notFound = !valid || (store.error instanceof ApiError && (store.error.status === 404 || store.error.status === 400));

  // A renamed store's old address still works (the API redirects); the address bar then shows the new one.
  const client = useQueryClient();
  const navigate = useNavigate();
  const { search } = useLocation();
  const current = store.data?.slug;
  useEffect(() => {
    if (!current || current === slug || !store.data) return;
    client.setQueryData(["store", current], store.data);
    void navigate(`/stores/${current}${search}`, { replace: true });
  }, [current, slug, search, store.data, client, navigate]);

  if (notFound) return <NotFoundView docTitle="Store not found" heading="We couldn't find that store" message="It may have closed, or the link may be broken." />;
  return (
    <div className={cn(CONTAINER, "flex flex-col gap-4 pb-16 md:gap-5 md:pt-6 lg:gap-6")}>
      {store.data ? (
        // Keyed by the store: opening another one starts fresh.
        <StoreContent key={store.data.id} store={store.data} />
      ) : store.isError ? (
        <Alert
          tone="danger"
          title="We couldn't load this store"
          className="mt-4 md:mt-0"
          action={
            <Button variant="outline" size="s" onClick={() => void store.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </Alert>
      ) : (
        <StoreLoading />
      )}
    </div>
  );
}

function StoreContent({ store }: { store: Store }) {
  const desktop = useMediaQuery(DESKTOP);
  const paged = useMediaQuery(PAGED);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseStoreView(params), [params]);
  // Choices keep the scroll position; flushSync shows the chosen chip or tab at once (a navigation is otherwise a
  // low-priority update that can lag a click). "Load more" and fixes replace the address instead of adding to Back.
  const go = (next: StoreView, replace = false) => void navigate(storeHref(store.slug, next), { replace, preventScrollReset: true, flushSync: true });
  const follow = useFollow(store.slug);
  const followers = follow.followerCount ?? store.followerCount;

  const tabs = useRef<HTMLDivElement>(null);
  const reviewsTab = useRef<HTMLButtonElement>(null);
  const seeAllReviews = () => {
    // The button goes away with the Home tab, so the keyboard continues from the Reviews tab.
    go(withTab(view, "reviews"));
    reviewsTab.current?.focus({ preventScroll: true });
    tabs.current?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <title>{`${store.name} · Vendora`}</title>
      <Banner store={store} />
      <StoreHeader store={store} followers={followers} follow={follow} desktop={desktop} />

      {/* Manual: arrow keys move between the tabs and Enter opens one, so each tab is one address in Back. */}
      <Tabs value={view.tab} onValueChange={(tab) => go(withTab(view, tab as StoreTab))} activationMode="manual">
        <div ref={tabs} className="scroll-mt-6">
          <TabsList aria-label="Store" className="-mx-4 px-4 md:mx-0 md:px-0">
            <TabsTrigger value="home">Home</TabsTrigger>
            <TabsTrigger value="products">All products ({count.format(store.productCount)})</TabsTrigger>
            <TabsTrigger ref={reviewsTab} value="reviews">
              Reviews ({count.format(store.rating.count)})
            </TabsTrigger>
            <TabsTrigger value="about">About</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="home" className="flex flex-col gap-6 pt-5 lg:gap-8 lg:pt-6">
          <ChipRow store={store} view={view} onPick={(next) => go(next)} />
          <BestSellers store={store} view={view} />
          <Reveal className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-6">
            <ReviewsBox store={store} onSeeAll={seeAllReviews} />
            <AboutCard store={store} followers={followers} />
          </Reveal>
        </TabsContent>

        <TabsContent value="products" className="flex flex-col gap-5 pt-5 lg:gap-6 lg:pt-6">
          <AllProducts store={store} view={view} paged={paged} desktop={desktop} go={go} />
        </TabsContent>

        <TabsContent value="reviews" className="pt-5 lg:pt-8">
          <AllReviews
            source={{ store: store.slug }}
            paged={paged}
            headingLevel={2}
            view={{ rating: view.rating, sort: view.reviewSort, page: view.page }}
            onChange={(next, how) => go({ ...view, rating: next.rating, reviewSort: next.sort, page: next.page }, how === "more" || how === "fix")}
          />
        </TabsContent>

        <TabsContent value="about" className="pt-5 lg:pt-8">
          <div className="max-w-[752px]">
            <AboutCard store={store} followers={followers} all />
          </div>
        </TabsContent>
      </Tabs>

      <Modal open={follow.ownStore} onOpenChange={(open) => !open && follow.closeOwnStore()} tone="default" title="That's your store" description="You can't follow your own store. Shoppers who follow it see it here." />
    </>
  );
}

/** Figma: the store's banner, 200 tall with a navy fade on desktop; phones 120 tall, edge to edge. Hero photo until the seller adds one. */
function Banner({ store }: { store: Store }) {
  return (
    <div
      aria-hidden
      className="relative -mx-4 h-30 bg-bg-inverse bg-cover bg-center md:mx-0 md:h-[200px] md:overflow-hidden md:rounded-2xl"
      style={{ backgroundImage: `url(${store.bannerUrl ?? "/images/hero.webp"})` }}
    >
      <div className="absolute inset-0 bg-linear-to-r from-[rgb(15_23_42/0.85)] to-[rgb(15_23_42/0.15)] max-lg:hidden" />
    </div>
  );
}

function StoreHeader({ store, followers, follow, desktop }: { store: Store; followers: number; follow: ReturnType<typeof useFollow>; desktop: boolean }) {
  const assistant = useAssistant();
  const stats = storeStats(store, followers, !desktop);
  const ask = (
    <Chip ai icon="sparkles" className={desktop ? "h-10" : "self-start"} onClick={() => assistant.open("shop", { ideas: [`What does ${store.name} sell?`, `What's best rated at ${store.name}?`, "How much is delivery?"] })}>
      Ask AI about this store
    </Chip>
  );
  return (
    <section aria-label="Store" className="flex flex-col gap-4">
      <div className="flex items-center gap-3 lg:gap-5">
        <Avatar name={store.name} src={store.logoUrl} size={desktop ? "l" : "m"} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="min-w-0 break-words type-heading-h4 text-text-primary lg:type-heading-h1">{store.name}</h1>
            {store.verified &&
              (desktop ? (
                <>
                  <Icon name="badge-check" size={22} className="text-icon-ai" />
                  <Badge variant="ai">Verified seller</Badge>
                </>
              ) : (
                <Icon name="badge-check" size={16} className="text-icon-ai" label="Verified seller" />
              ))}
          </div>
          {stats.length > 0 && (
            <p className="type-body-xs text-text-secondary lg:type-body-s">
              {stats.map((s, i) => (
                <Fragment key={s}>
                  {i > 0 && <span aria-hidden> · </span>}
                  <span className="whitespace-nowrap">{s}</span>
                </Fragment>
              ))}
            </p>
          )}
        </div>
        {desktop && (
          <div className="flex shrink-0 items-center gap-3">
            {ask}
            <FollowButton follow={follow} fullWidth={false} />
          </div>
        )}
      </div>
      {/* Phones (Figma): Follow across the screen, then the AI chip. */}
      {!desktop && (
        <div className="flex flex-col gap-3">
          <FollowButton follow={follow} fullWidth />
          {ask}
        </div>
      )}
    </section>
  );
}

function FollowButton({ follow, fullWidth }: { follow: ReturnType<typeof useFollow>; fullWidth: boolean }) {
  return (
    <Button
      variant={follow.following ? "outline" : "secondary"}
      size="m"
      icon={follow.following ? "check" : "plus"}
      fullWidth={fullWidth}
      // Not disabled while the state loads (a disabled button drops the keyboard focus); it just ignores presses.
      aria-disabled={!follow.ready || undefined}
      onClick={follow.toggle}
    >
      {follow.following ? "Following" : "Follow"}
    </Button>
  );
}

/** Figma's chips: All, the store's categories and Deals. The Home tab and All products share the choice. */
function ChipRow({ store, view, onPick }: { store: Store; view: StoreView; onPick: (next: StoreView) => void }) {
  const chips = chipsOf(store);
  if (chips.length <= 1) return null;
  return (
    <ul aria-label="Show" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Chip selected={isChosen(chip, view)} onClick={() => onPick({ ...view, category: chip.category, deal: chip.deal, page: 1 })}>
            {chip.label}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

/** "Best sellers from this store": the chip's four best sellers, and "See all" opens All products sorted the same way. */
function BestSellers({ store, view }: { store: Store; view: StoreView }) {
  const chips = chipsOf(store);
  const chip = chips.find((c) => isChosen(c, view)) ?? chips[0]!;
  const best = useSearch(toSearch(store.slug, view, { sort: "best_selling", page: 1 }));
  const items = best.data?.items.slice(0, 4) ?? [];
  const title = view.deal ? "Deals from this store" : view.category ? `Best sellers in ${chip.label}` : "Best sellers from this store";
  const seeAll = storeHref(store.slug, { ...withTab(view, "products"), sort: "best_selling" });
  return (
    <section aria-labelledby="best-sellers" className="flex flex-col gap-4 lg:gap-5">
      <SectionHeader id="best-sellers" title={title} link={chip.count > 0 ? { to: seeAll, label: `See all ${count.format(chip.count)}` } : undefined} />
      {best.isError && !best.data ? (
        <Alert
          tone="danger"
          title="We couldn't load these products"
          action={
            <Button variant="outline" size="s" onClick={() => void best.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </Alert>
      ) : !best.data ? (
        <div aria-busy="true" className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-4 lg:gap-5">
          <span className="sr-only">Loading products…</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="aspect-square w-full rounded-lg" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-5 w-20" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-bg-subtle p-5 type-body-s text-text-secondary">Nothing here right now. New products show up as soon as the seller adds them.</p>
      ) : (
        <ul aria-busy={best.isPlaceholderData || undefined} className={cn("grid grid-cols-2 gap-x-3 gap-y-6 transition-opacity duration-150 ease-vendora md:grid-cols-4 md:gap-x-4 lg:gap-5", best.isPlaceholderData && "opacity-60")}>
          {items.map((card, i) => (
            <Reveal as="li" key={card.id} delay={stagger(i)} className="flex">
              <ProductCard card={card} size="auto" />
            </Reveal>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The Home tab's ratings: the score, stars, count and a bar per star (Figma's AI summary waits for Vendora AI). */
function ReviewsBox({ store, onSeeAll }: { store: Store; onSeeAll: () => void }) {
  const reviews = useReviews({ store: store.slug }, FIRST, 1);
  const total = reviews.data?.summary.count ?? 0;
  return (
    <section aria-labelledby="store-reviews" className="flex flex-col gap-4 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default lg:p-6">
      <h2 id="store-reviews" className="type-heading-h4 text-text-primary">
        Store reviews
      </h2>
      {reviews.isError && !reviews.data ? (
        <ReviewsError onRetry={() => void reviews.refetch()} />
      ) : !reviews.data ? (
        <Skeleton className="h-52 rounded-xl" />
      ) : total === 0 ? (
        <NoReviews of="store" />
      ) : (
        <>
          <RatingSummary summary={reviews.data.summary} noun="store" />
          <button type="button" onClick={onSeeAll} className="self-start rounded-sm type-label-m text-text-primary hover:underline">
            See all {count.format(total)} {total === 1 ? "review" : "reviews"}
          </button>
        </>
      )}
    </section>
  );
}

/** Figma's About card (Home tab, 400 wide); the About tab shows every row. */
function AboutCard({ store, followers, all = false }: { store: Store; followers: number; all?: boolean }) {
  const rows = aboutRows(store, followers, all);
  const id = all ? "about-store-full" : "about-store";
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default lg:p-6">
      <h2 id={id} className="type-heading-h4 text-text-primary">
        About {store.name}
      </h2>
      <p className="whitespace-pre-line type-body-s text-text-secondary">{store.description ?? `${store.name} hasn't added a description yet.`}</p>
      {rows.length > 0 && (
        <dl className="flex flex-col gap-3">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4">
              <dt className="type-body-s text-text-secondary">{row.label}</dt>
              <dd className="text-right type-label-m text-text-primary">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** All products: the chips, the count and Sort, then the grid with page numbers (tablets and up) or Load more (phones). */
function AllProducts({ store, view, paged, desktop, go }: { store: Store; view: StoreView; paged: boolean; desktop: boolean; go: (next: StoreView, replace?: boolean) => void }) {
  const state = toSearch(store.slug, view);
  const data = useResultPages(state, paged).first.data;
  const total = data?.totalItems ?? 0;

  // After a page number, the keyboard and the screen continue from the products' heading, not the top of the store.
  const heading = useRef<HTMLHeadingElement>(null);
  const jumped = useRef(false);
  useEffect(() => {
    if (!jumped.current) return;
    jumped.current = false;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [view.page]);

  return (
    <>
      <ChipRow store={store} view={view} onPick={(next) => go(next)} />
      <div className="flex items-center justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} aria-live="polite" className="scroll-mt-24 type-heading-h5 text-text-primary outline-none">
          {data ? `${count.format(total)} ${total === 1 ? "product" : "products"}` : "Products"}
        </h2>
        <SortMenu look={desktop ? "desktop" : "toolbar"} sort={view.sort} onChange={(sort) => go({ ...view, sort, page: 1 })} />
      </div>
      <ProductResults
        state={state}
        paged={paged}
        hrefFor={(page) => storeHref(store.slug, { ...view, page })}
        onPageLink={() => (jumped.current = true)}
        empty={
          <div className="flex flex-col items-start gap-3 rounded-xl bg-bg-subtle p-5">
            <p className="type-body-s text-text-secondary">Nothing here right now.</p>
            {(view.category || view.deal) && (
              <Button variant="outline" size="s" onClick={() => go({ ...view, category: null, deal: false, page: 1 })}>
                Show all products
              </Button>
            )}
          </div>
        }
      />
    </>
  );
}

function StoreLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4 md:gap-5 lg:gap-6">
      <span className="sr-only">Loading the store…</span>
      <Skeleton className="-mx-4 h-30 rounded-none md:mx-0 md:h-[200px] md:rounded-2xl" />
      <div className="flex items-center gap-3 lg:gap-5">
        <Skeleton className="size-10 shrink-0 rounded-full lg:size-14" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-48 lg:h-9 lg:w-80" />
          <Skeleton className="h-4 w-64 lg:w-[28rem]" />
        </div>
      </div>
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
