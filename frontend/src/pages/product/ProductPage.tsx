import { useCallback, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { ApiError } from "@/api/client";
import { ProductCard } from "@/components/catalog/ProductCard";
import { SectionHeader } from "@/components/catalog/CatalogParts";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { Rating } from "@/components/ui/Rating";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { cn } from "@/lib/cn";
import { Reveal } from "@/lib/motion";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { NotFoundView } from "@/pages/NotFoundPage";
import { Gallery } from "./Gallery";
import { useProduct, useRelated } from "./productApi";
import { AboutItem, AskAboutProduct, BuyBox, DeliveryBox, Fold, PriceBlock, ProductLoading, SaveButton, SellerCard, ShareButton, SpecsTable, StockLine, StoreLink, VariantPicker } from "./ProductParts";
import { descriptionLines, isProductId, pickVariant, SOLD_LINE, type Product } from "./productState";
import { AllReviews, OverviewReviews, OverviewSummary } from "./Reviews";
import { ReportListing } from "./ReportListing";

const count = new Intl.NumberFormat("en-PH");

/**
 * /products/:id (Figma "Product Detail": desktop 1440, phone 390). One GET /products/{id} for the page, then the reviews
 * and "Customers also bought" on their own. The option shown is in the address (?variant=), so a shared link opens the
 * same one. Add to cart and the quantity are in BuyBox (F4a); Buy now comes with checkout (F4b).
 */
export default function ProductPage() {
  const { id = "" } = useParams();
  const valid = isProductId(id);
  const product = useProduct(id, valid);
  const notFound = !valid || (product.error instanceof ApiError && (product.error.status === 404 || product.error.status === 400));

  if (notFound) return <NotFoundView docTitle="Product not found" heading="We couldn't find that product" message="It may have been removed, or the link may be broken." />;
  return (
    <div className={cn(CONTAINER, "flex flex-col gap-5 pb-16 pt-4 lg:gap-6 lg:pt-6")}>
      {product.data ? (
        // Keyed by the product: opening another one (e.g. from Customers also bought) starts fresh, without the last
        // product's review filter, open tab or photo.
        <ProductView key={product.data.id} product={product.data} onDealEnd={product.refetch} />
      ) : product.isError ? (
        <Alert
          tone="danger"
          title="We couldn't load this product"
          action={
            <Button variant="outline" size="s" onClick={() => void product.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </Alert>
      ) : (
        <ProductLoading />
      )}
    </div>
  );
}

function ProductView({ product, onDealEnd }: { product: Product; onDealEnd: () => unknown }) {
  const desktop = useMediaQuery(DESKTOP);
  const [params, setParams] = useSearchParams();
  const variant = pickVariant(product.variants, params.get("variant"));
  // flushSync: the chosen option shows at once (a navigation is otherwise a low-priority update that can lag a click).
  const pick = (variantId: string) =>
    setParams(
      (p) => {
        p.set("variant", variantId);
        return p;
      },
      { replace: true, preventScrollReset: true, flushSync: true }
    );
  const dealEnd = useCallback(() => void onDealEnd(), [onDealEnd]);
  const [tab, setTab] = useState("overview");
  const tabs = useRef<HTMLDivElement>(null);
  const reviewsTab = useRef<HTMLButtonElement>(null);
  const reviewCount = product.rating.count ?? 0;
  const lines = descriptionLines(product.description);
  const deal = variant.compareAtCentavos !== null && variant.savingsPercent > 0;

  const breadcrumbs = [
    { label: "Home", to: "/" },
    ...product.breadcrumbs.filter((b) => b.slug && b.name).map((b) => ({ label: b.name!, to: `/search?category=${encodeURIComponent(b.slug!)}` })),
    { label: product.title }
  ];

  return (
    <>
      <title>{`${product.title} · Vendora`}</title>
      <Breadcrumbs items={breadcrumbs} />

      <div className="grid gap-6 md:grid-cols-2 md:gap-8 lg:grid-cols-[minmax(0,640fr)_minmax(0,512fr)] lg:gap-12">
        <div>
          <Gallery
            photos={product.images}
            title={product.title}
            desktop={desktop}
            badge={deal ? <Badge variant="deal">-{variant.savingsPercent}% deal</Badge> : undefined}
            actions={
              <>
                <SaveButton product={product} />
                <ShareButton title={product.title} />
              </>
            }
          />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-3">
            <StoreLink store={product.store} desktop={desktop} />
            <h1 className="type-heading-h3 text-text-primary lg:type-heading-h1">{product.title}</h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 type-body-s text-text-secondary">
              {reviewCount > 0 ? <Rating value={product.rating.avg ?? 0} count={reviewCount} /> : <span>No ratings yet</span>}
              <span aria-hidden>·</span>
              <span>{SOLD_LINE}</span>
            </p>
          </div>
          <hr className="border-border-default max-lg:hidden" />
          <PriceBlock variant={variant} onDealEnd={dealEnd} />
          <VariantPicker product={product} variant={variant} onPick={pick} />
          <StockLine variant={variant} />
          {desktop && <BuyBox key={variant.id} product={product} variant={variant} desktop />}
          <DeliveryBox product={product} variant={variant} desktop={desktop} />
          <SellerCard store={product.store}>
            <ReportListing product={product} />
          </SellerCard>
          <AskAboutProduct productId={product.id} reviewCount={reviewCount} desktop={desktop} />
        </div>
      </div>

      <Reveal className="pt-4 lg:pt-10">
        {desktop ? (
          <Tabs value={tab} onValueChange={setTab}>
            <div ref={tabs} className="scroll-mt-6">
              <TabsList aria-label="Product details">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="specs">Specifications</TabsTrigger>
                <TabsTrigger ref={reviewsTab} value="reviews">Reviews ({count.format(reviewCount)})</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="overview" className="flex flex-col gap-10 pt-8">
              <div className="grid grid-cols-[minmax(0,1fr)_400px] gap-12">
                <div className="flex flex-col gap-10">
                  <section aria-labelledby="about-title" className="flex flex-col gap-5">
                    <h2 id="about-title" className="type-heading-h3 text-text-primary">
                      About this item
                    </h2>
                    <AboutItem lines={lines} />
                  </section>
                  <section aria-labelledby="specs-title" className="flex flex-col gap-5">
                    <h2 id="specs-title" className="type-heading-h3 text-text-primary">
                      Specifications
                    </h2>
                    <SpecsTable specs={product.specs} labelledBy="specs-title" />
                  </section>
                </div>
                <section aria-labelledby="reviews-title" className="flex flex-col gap-5">
                  <h2 id="reviews-title" className="type-heading-h3 text-text-primary">
                    Customer reviews
                  </h2>
                  <OverviewSummary productId={product.id} />
                </section>
              </div>
              <OverviewReviews
                productId={product.id}
                onSeeAll={() => {
                  // The button goes away with the Overview, so the keyboard continues from the Reviews tab.
                  setTab("reviews");
                  reviewsTab.current?.focus({ preventScroll: true });
                  tabs.current?.scrollIntoView({ block: "start" });
                }}
              />
            </TabsContent>
            <TabsContent value="specs" className="pt-8">
              <div className="max-w-[752px]">
                <SpecsTable specs={product.specs} />
              </div>
            </TabsContent>
            <TabsContent value="reviews" className="pt-8">
              <AllReviews source={{ product: product.id }} paged />
            </TabsContent>
          </Tabs>
        ) : (
          <div className="border-t border-border-default">
            <Fold title="About this item">
              <AboutItem lines={lines} />
            </Fold>
            <Fold title="Specifications">
              <SpecsTable specs={product.specs} />
            </Fold>
            <Fold title="Reviews" summary={reviewCount > 0 ? `${(product.rating.avg ?? 0).toFixed(1)} ★ · ${count.format(reviewCount)} ratings` : "No reviews yet"} defaultOpen>
              <AllReviews source={{ product: product.id }} paged={false} />
            </Fold>
          </div>
        )}
      </Reveal>

      <Related product={product} desktop={desktop} />
      {/* Last on the page, so the bar stays at the bottom of the screen all the way down (phones and tablets). */}
      {!desktop && <BuyBox key={variant.id} product={product} variant={variant} desktop={false} />}
    </>
  );
}

/** "Customers also bought": best sellers from the same category (GET /related). Hidden when there are none. */
function Related({ product, desktop }: { product: Product; desktop: boolean }) {
  const related = useRelated(product.id).data ?? [];
  if (related.length === 0) return null;
  const category = product.category.slug;
  return (
    <Reveal as="section" aria-labelledby="related-title" className="flex flex-col gap-5 pt-10">
      <SectionHeader id="related-title" title="Customers also bought" link={category ? { to: `/search?category=${encodeURIComponent(category)}`, label: "See all" } : undefined} />
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0">
        {related.map((card, i) => (
          <li key={card.id} className={cn("flex w-40 shrink-0 md:w-56 lg:w-auto", i >= 5 && "lg:hidden")}>
            <ProductCard card={card} size={desktop ? "default" : "compact"} />
          </li>
        ))}
      </ul>
    </Reveal>
  );
}
