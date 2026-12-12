import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import {
  CategoryTile,
  SectionHeader,
  StoreCard,
} from "@/components/catalog/CatalogParts";
import { ProductCard, type Card } from "@/components/catalog/ProductCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { CONTAINER, DEALS_LINK } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { Reveal } from "@/lib/motion";
import { stagger } from "@/lib/motionUtils";
import { useCountdown } from "@/lib/useCountdown";
import { countdownText, useHome, type HomeData } from "./homeApi";

const SELL = "/seller/onboarding";
const chip =
  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 type-label-m";

/**
 * "/" (Figma "Home": desktop 1440, tablet 768, phone 390). The hero, trust strip, Vendora AI band and the seller band
 * are fixed content; Shop by category, Today's deals, Best sellers and Top-rated stores come from GET /home (cached a
 * minute for everyone). The fixed parts show at once; the data parts show grey cards while they load.
 */
export default function HomePage() {
  const home = useHome();
  const data = home.data;
  return (
    <div
      className={cn(
        CONTAINER,
        "flex flex-col gap-10 pb-12 pt-4 md:gap-12 lg:gap-16 lg:pb-20 lg:pt-6",
      )}
    >
      <title>Vendora · Great finds from sellers you trust</title>
      <QuickChips />
      <Hero />
      <TrustStrip />
      {home.isError && (
        <Alert
          tone="danger"
          title="We couldn't load today's products"
          action={
            <Button
              variant="outline"
              size="s"
              onClick={() => void home.refetch()}
            >
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </Alert>
      )}
      <Categories data={data} />
      <Deals data={data} loading={home.isPending} />
      <AiBand />
      <BestSellers data={data} loading={home.isPending} />
      <TopStores data={data} />
      <SellBand />
    </div>
  );
}

/** Phones and tablets: the deals and main categories as chips under the header (Figma). */
function QuickChips() {
  const links = [
    ["Electronics", "electronics"],
    ["Fashion", "fashion"],
    ["Home & Kitchen", "home-kitchen"],
    ["Beauty", "beauty"],
    ["Sports", "sports-fitness"],
  ];
  return (
    <nav
      aria-label="Shop by category"
      className="-mx-4 -mt-1 overflow-x-auto px-4 md:-mx-6 md:px-6 lg:hidden"
    >
      <ul className="flex gap-2">
        <li>
          <Link
            to={DEALS_LINK.to}
            className={cn(chip, "bg-bg-inverse text-text-inverse")}
          >
            <Icon name="zap" size={16} />
            Deals
          </Link>
        </li>
        {links.map(([label, slug]) => (
          <li key={slug}>
            <Link
              to={`/search?category=${slug}`}
              className={cn(
                chip,
                "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle",
              )}
            >
              {label}
            </Link>
          </li>
        ))}
        <li>
          <Link
            to="/search?sort=newest"
            className={cn(
              chip,
              "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle",
            )}
          >
            New arrivals
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function Hero() {
  const assistant = useAssistant();
  return (
    <section
      aria-labelledby="hero-title"
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_384px]"
    >
      {/* Phones: the photo on top. Tablets and up: the photo fills the card and fades out behind the text. */}
      <div className="relative flex flex-col overflow-hidden rounded-xl bg-bg-subtle md:min-h-90 md:flex-row md:items-center lg:min-h-110 lg:rounded-2xl">
        <div
          className="aspect-[2.1] bg-[url(/images/hero.webp)] bg-cover bg-center md:absolute md:inset-y-0 md:right-0 md:aspect-auto md:w-[42%] md:bg-[position:78%_50%] lg:inset-0 lg:w-auto lg:bg-[length:147%_auto] lg:bg-[position:15%_50%]"
          aria-hidden
        />
        <div
          className="absolute inset-0 hidden bg-linear-to-r from-[#f6f1ea] from-35% via-[#f6f1ea]/85 via-50% to-transparent to-75% lg:block"
          aria-hidden
        />
        <div className="relative flex flex-col items-start gap-4 p-5 md:max-w-[58%] md:p-8 lg:max-w-[56%] lg:gap-5 lg:p-12">
          <Badge variant="deal">Holiday Sale · Up to 40% off</Badge>
          <h1
            id="hero-title"
            className="type-heading-h1 text-text-primary lg:type-display-l"
          >
            Great finds from sellers you trust.
          </h1>
          <p className="type-body-s text-text-secondary lg:type-body-l">
            <span className="lg:hidden">
              2M+ products from 12,000 verified sellers, with buyer protection
              on every order.
            </span>
            <span className="max-lg:hidden">
              Shop 2M+ products from 12,000 verified independent sellers — fast
              delivery and buyer protection on every order.
            </span>
          </p>
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:gap-3">
            <ButtonLink
              to={DEALS_LINK.to}
              variant="primary"
              size="l"
              className="max-md:w-full"
            >
              <span className="md:hidden lg:inline">
                Shop today&apos;s deals
              </span>
              <span className="hidden md:inline lg:hidden">Shop deals</span>
            </ButtonLink>
            <Button
              variant="ai"
              size="l"
              icon="sparkles"
              className="max-md:w-full"
              onClick={() => assistant.open()}
            >
              Ask Vendora AI
            </Button>
          </div>
        </div>
      </div>
      <div className="hidden flex-col gap-6 lg:flex">
        <div className="flex flex-1 flex-col items-start gap-3 rounded-xl bg-bg-inverse p-7">
          <span
            aria-hidden
            className="flex size-10 items-center justify-center rounded-md bg-bg-accent text-text-on-accent"
          >
            <Icon name="store" size={20} />
          </span>
          <h2 className="type-heading-h3 text-text-inverse">
            Turn your products into a business
          </h2>
          <p className="type-body-s text-text-inverse-muted">
            0% commission for your first 30 days.
          </p>
          <ButtonLink to={SELL} variant="primary" size="s">
            Start selling
          </ButtonLink>
        </div>
        <div className="flex flex-1 flex-col items-start justify-center gap-3 rounded-xl bg-bg-ai-subtle p-7 inset-ring inset-ring-border-ai">
          <p className="flex items-center gap-1 type-label-s text-text-ai">
            <Icon name="sparkles" size={14} />
            Vendora AI
          </p>
          <h2 className="type-heading-h3 text-text-primary">
            Not sure what to buy?
          </h2>
          <p className="type-body-s text-text-secondary">
            Ask in plain words and get picks from real store data.
          </p>
          <Chip ai icon="sparkles" onClick={() => assistant.ask("What's a good gift for a runner under ₱2,500?")}>
            Try: gift for a runner under ₱2,500
          </Chip>
        </div>
      </div>
    </section>
  );
}

const PROMISES: [IconName, string, string][] = [
  ["truck", "Free delivery", "On orders over ₱999"],
  ["rotate-ccw", "30-day returns", "Free and easy"],
  ["shield-check", "Buyer protection", "Item as described or money back"],
  ["lock", "Secure checkout", "Encrypted payments by PayMongo"],
];
/** Tablets and phones: one chip each (Figma: "Free delivery ₱999+"). */
const SHORT_PROMISE = [
  "Free delivery ₱999+",
  "30-day returns",
  "Buyer protection",
  "Secure checkout",
];

function TrustStrip() {
  return (
    // Phones scroll it sideways; it has no links, so it takes keyboard focus itself (arrow keys then scroll it).
    <section
      aria-label="Shopping on Vendora"
      tabIndex={0}
      className="-mx-4 overflow-x-auto px-4 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-focus md:-mx-6 md:px-6 lg:mx-0 lg:overflow-visible lg:px-0"
    >
      <ul className="flex gap-2 lg:justify-between lg:gap-6 lg:rounded-xl lg:bg-bg-subtle lg:px-8 lg:py-5">
        {PROMISES.map(([icon, title, sub], i) => (
          <li
            key={title}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 inset-ring inset-ring-border-default lg:gap-3 lg:rounded-none lg:p-0 lg:inset-ring-0"
          >
            <span
              aria-hidden
              className="flex items-center justify-center text-icon-primary lg:size-10 lg:rounded-full lg:bg-bg-page"
            >
              <Icon name={icon} size={18} />
            </span>
            <span className="type-label-xs text-text-primary lg:hidden">
              {SHORT_PROMISE[i]}
            </span>
            <span className="max-lg:hidden">
              <span className="block type-label-m text-text-primary">
                {title}
              </span>
              <span className="block type-body-xs text-text-secondary">
                {sub}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Categories({ data }: { data: HomeData | undefined }) {
  const categories = data?.categories.slice(0, 6);
  return (
    <Reveal
      as="section"
      aria-labelledby="categories-title"
      className="flex flex-col gap-4 lg:gap-6"
    >
      <div className="max-md:hidden">
        <SectionHeader
          id="categories-title"
          title="Shop by category"
          subtitle={
            <span className="max-lg:hidden">
              24 categories, thousands of independent brands
            </span>
          }
          link={{ to: "/search", label: "All categories" }}
        />
      </div>
      <h2 id="categories-title-phone" className="sr-only md:hidden">
        Shop by category
      </h2>
      <ul className="grid grid-cols-3 gap-3 md:grid-cols-6 md:gap-4 lg:gap-6">
        {categories
          ? categories.map((c) => (
              <li key={c.slug}>
                <CategoryTile slug={c.slug} name={c.name} />
              </li>
            ))
          : Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="flex flex-col items-center gap-2">
                <Skeleton className="aspect-square w-full rounded-lg" />
                <Skeleton className="h-4 w-16" />
              </li>
            ))}
      </ul>
    </Reveal>
  );
}

/** A row of cards: desktop 5, tablet 3 (per row), phones scroll sideways (deals) or show two per row. */
function CardRow({
  items,
  loading,
  phone,
  rank1 = false,
  rows = 1,
}: {
  items: Card[] | undefined;
  loading: boolean;
  phone: "scroll" | "grid";
  rank1?: boolean;
  rows?: number;
}) {
  const shown = (n: number) => (items ?? []).slice(0, n);
  if (loading) return <LoadingCards />;
  if (!items?.length)
    return (
      <p className="type-body-s text-text-secondary">
        Nothing here right now. Check back soon.
      </p>
    );
  return (
    <>
      <ul
        className={cn(
          "grid gap-x-4 gap-y-8 lg:grid-cols-5 lg:gap-x-5",
          "max-lg:hidden",
        )}
      >
        {shown(5).map((c, i) => (
          <Reveal as="li" key={c.id} delay={stagger(i)} className="flex">
            <ProductCard card={c} rank1={rank1 && i === 0} />
          </Reveal>
        ))}
      </ul>
      <ul className="hidden grid-cols-3 gap-x-4 gap-y-8 md:grid lg:hidden">
        {shown(3 * rows).map((c, i) => (
          <li key={c.id} className="flex">
            <ProductCard card={c} rank1={rank1 && i === 0} />
          </li>
        ))}
      </ul>
      {phone === "scroll" ? (
        <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:hidden">
          {(items ?? []).map((c, i) => (
            <li key={c.id} className="flex w-43 shrink-0">
              <ProductCard card={c} size="compact" rank1={rank1 && i === 0} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-6 md:hidden">
          {shown(4).map((c, i) => (
            <li key={c.id} className="flex">
              <ProductCard card={c} size="compact" rank1={rank1 && i === 0} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function LoadingCards() {
  return (
    <div
      aria-busy="true"
      className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5 lg:gap-5"
    >
      <span className="sr-only">Loading…</span>
      {Array.from({ length: 5 }, (_, i) => (
        <div
          key={i}
          className={cn(
            "flex flex-col gap-3",
            i >= 2 && "max-md:hidden",
            i >= 3 && "md:max-lg:hidden",
          )}
        >
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}

function DealsEnd({ endsAt }: { endsAt: string }) {
  const left = useCountdown(Date.parse(endsAt));
  return <>{left > 0 ? `Ends in ${countdownText(left)}` : "Ending now"}</>;
}

function Deals({
  data,
  loading,
}: {
  data: HomeData | undefined;
  loading: boolean;
}) {
  const endsAt = data?.todaysDeals.endsAt;
  const subtitle = (
    <>
      {endsAt ? <DealsEnd endsAt={endsAt} /> : "Hand-picked offers"}
      <span className="max-lg:hidden">
        {" "}
        · Limited stock from verified sellers
      </span>
    </>
  );
  return (
    <Reveal
      as="section"
      aria-labelledby="deals-title"
      className="flex flex-col gap-4 lg:gap-6"
    >
      <SectionHeader
        id="deals-title"
        title="Today's deals"
        subtitle={subtitle}
        link={{ to: DEALS_LINK.to, label: "See all deals" }}
      />
      <CardRow
        items={data?.todaysDeals.items}
        loading={loading}
        phone="scroll"
      />
    </Reveal>
  );
}

function BestSellers({
  data,
  loading,
}: {
  data: HomeData | undefined;
  loading: boolean;
}) {
  return (
    <Reveal
      as="section"
      aria-labelledby="best-title"
      className="flex flex-col gap-4 lg:gap-6"
    >
      <SectionHeader
        id="best-title"
        title="Best sellers"
        subtitle={
          <>
            Most-loved this week
            <span className="max-lg:hidden"> across Vendora</span>
          </>
        }
        link={{ to: "/search?sort=best_selling", label: "See all" }}
      />
      <CardRow
        items={data?.bestSellers}
        loading={loading}
        phone="grid"
        rank1
        rows={2}
      />
    </Reveal>
  );
}

/** Desktop four, phones scroll sideways; tablets leave this section out (Figma). */
function TopStores({ data }: { data: HomeData | undefined }) {
  const stores = data?.topStores ?? [];
  if (!stores.length) return null;
  return (
    <Reveal
      as="section"
      aria-labelledby="stores-title"
      className="flex flex-col gap-4 md:max-lg:hidden lg:gap-6"
    >
      {/* "Browse all stores" isn't here: there's no page listing every store yet. */}
      <SectionHeader
        id="stores-title"
        title="Top-rated stores"
        subtitle={
          <span className="max-lg:hidden">
            Verified sellers with 98%+ positive feedback
          </span>
        }
      />
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0">
        {stores.slice(0, 4).map((s, i) => (
          <li key={s.slug} className="w-72 shrink-0 lg:w-auto">
            <StoreCard store={s} index={i} className="h-full" />
          </li>
        ))}
      </ul>
    </Reveal>
  );
}

function PreviewBubble({ children }: { children: ReactNode }) {
  return (
    <p className="ml-auto max-w-[85%] rounded-xl rounded-br-sm bg-bg-inverse px-4 py-2.5 type-body-s text-text-inverse">
      {children}
    </p>
  );
}

/** "Shop smarter. Just ask." with a picture of a chat. The picture isn't interactive; the buttons open Vendora AI. */
function AiBand() {
  const assistant = useAssistant();
  const ask = () => assistant.open();
  return (
    <Reveal
      as="section"
      aria-labelledby="ai-title"
      className="grid items-center gap-6 rounded-2xl bg-bg-ai-subtle p-5 inset-ring inset-ring-border-ai md:grid-cols-2 md:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.24fr)] lg:gap-12 lg:px-12 lg:py-14"
    >
      <div className="flex flex-col items-start gap-3 lg:gap-4">
        <p className="type-label-s text-text-ai">New · Vendora AI</p>
        <h2
          id="ai-title"
          className="type-heading-h1 text-text-primary lg:type-display-m"
        >
          Shop smarter. Just ask.
        </h2>
        <p className="hidden type-body-m text-text-secondary lg:block">
          Ask about any product, compare options or check your order. Vendora AI
          answers from live store data — and only you can see your orders.
        </p>
        <Button
          variant="ai"
          size="l"
          icon="sparkles"
          className="max-md:hidden"
          onClick={ask}
        >
          Start a conversation
        </Button>
      </div>
      {/* The chat is a picture (hidden from screen readers, summed up in its label); the chips under it are real buttons. */}
      <div className="flex flex-col gap-4 rounded-xl bg-bg-page p-4 shadow-lg md:p-5">
        <div
          role="img"
          aria-label="An example chat: Vendora AI suggests products with their price and rating"
          className="flex flex-col gap-4"
        >
          <PreviewBubble>
            <span className="max-lg:hidden">
              Which headphones are best for long flights under ₱10,000?
            </span>
            <span className="lg:hidden">Gift for a runner under ₱2,500?</span>
          </PreviewBubble>
          <div className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-bg-ai text-text-inverse">
              <Icon name="sparkles" size={14} />
            </span>
            <div className="flex flex-col gap-1">
              <span className="type-label-s text-text-ai">Vendora AI</span>
              <span className="type-body-s text-text-primary max-lg:hidden">
                AuraSound Pro is the top pick: 40-hour battery, adaptive noise
                cancelling and 4.7★ from 2,341 reviews. It&apos;s 25% off today.
              </span>
              <span className="type-body-s text-text-primary lg:hidden">
                Try the Hydra Steel bottle (₱1,099, 4.8★) or the Flow Grip yoga
                set (₱2,099).
              </span>
            </div>
          </div>
          <div className="hidden items-center gap-3 rounded-lg p-2.5 inset-ring inset-ring-border-default lg:flex">
            <img
              src="/images/products/headphones.webp"
              alt=""
              width={1024}
              height={1024}
              className="size-16 rounded-md bg-bg-subtle object-cover"
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate type-label-s text-text-primary">
                AuraSound Pro Wireless Headphones
              </span>
              <span className="type-body-xs text-text-secondary">
                ★ 4.7 · 40h battery · ANC
              </span>
              <span className="type-price-m text-text-primary">₱7,499</span>
            </span>
            <span className="rounded-md bg-bg-accent px-3 py-1.5 type-label-s text-text-on-accent">
              Add
            </span>
          </div>
        </div>
        <div className="hidden flex-wrap gap-2 lg:flex">
          {/* The label, and the whole question it asks ("similar" to what is only clear next to the picture above). */}
          {[
            [
              "Compare with similar",
              "Compare the AuraSound Pro with similar headphones.",
            ],
            ["Where is my order?", "Where is my order?"],
            ["Gift ideas under ₱2,500", "Gift ideas under ₱2,500?"],
          ].map(([label, question = ""]) => (
            <Chip
              key={label}
              ai
              icon="sparkles"
              onClick={() => assistant.ask(question)}
            >
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <Button
        variant="ai"
        size="l"
        icon="sparkles"
        fullWidth
        className="md:hidden"
        onClick={ask}
      >
        Ask Vendora AI
      </Button>
    </Reveal>
  );
}

function SellBand() {
  const stats = [
    ["12k+", "Active sellers"],
    ["2M+", "Products listed"],
    ["98%", "On-time payouts"],
  ];
  return (
    <Reveal
      as="section"
      aria-labelledby="sell-title"
      className="flex flex-col gap-5 rounded-2xl bg-bg-inverse p-6 md:p-8 lg:flex-row lg:items-center lg:justify-between lg:px-14 lg:py-12"
    >
      <div className="flex flex-col gap-3">
        <p className="type-label-xs uppercase tracking-wide text-text-inverse-muted">
          Sell on Vendora
        </p>
        <h2
          id="sell-title"
          className="type-heading-h2 text-text-inverse lg:max-w-140 lg:type-display-m"
        >
          <span className="md:hidden">Reach millions of shoppers.</span>
          <span className="max-md:hidden">
            Reach millions of shoppers. Keep more of every sale.
          </span>
        </h2>
        <p className="type-body-s text-text-inverse-muted md:max-lg:hidden lg:max-w-136 lg:type-body-m">
          <span className="lg:hidden">
            Open your store in minutes and get paid weekly.
          </span>
          <span className="max-lg:hidden">
            Open your store in minutes, get paid weekly, and let Vendora AI
            answer buyer questions for you 24/7.
          </span>
        </p>
      </div>
      <div className="flex flex-col gap-6 md:items-start lg:items-end">
        <dl className="hidden gap-10 lg:flex">
          {stats.map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="whitespace-nowrap type-body-xs text-text-inverse-muted">
                {label}
              </dt>
              <dd className="type-heading-h2 text-text-inverse">{value}</dd>
            </div>
          ))}
        </dl>
        <ButtonLink
          to={SELL}
          variant="primary"
          size="l"
          className="max-md:w-full"
        >
          Start selling — it&apos;s free
        </ButtonLink>
      </div>
    </Reveal>
  );
}
