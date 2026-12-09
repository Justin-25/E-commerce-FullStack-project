import { useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router";
import { useToggleWishlist, useWishlist, useWishlistIds, type WishlistItem } from "@/catalog/useWishlist";
import { ProductCard } from "@/components/catalog/ProductCard";
import { Icon } from "@/components/icons/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";
import { useCountdown } from "@/lib/useCountdown";
import { LoadError } from "../account/security/parts";
import { LoadingGrid } from "../search/SearchParts";
import { useEmailPreferences } from "./wishlistApi";
import { dealsEndText, dropBanner, itemCount, visibleItems, wishlistSubtitle, type DropBanner } from "./wishlistState";

const GRID = "grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-4 md:gap-y-8 lg:grid-cols-4";

/**
 * /wishlist (Figma "Wishlist — Desktop / Mobile", F3d-2): the saved products newest first, the price-drop email switch,
 * the violet banner when saved items got cheaper (the 2 biggest savings named, with the deals' countdown), and the
 * cards. A heart takes its card off at once (back if the server refuses); a product that's no longer sold stays,
 * greyed, until it's removed. No "Add to cart" yet (the cart comes in F4).
 */
export default function WishlistPage() {
  const list = useWishlist();
  const savedIds = useWishlistIds().data;
  const emails = useEmailPreferences();
  const toggle = useToggleWishlist();
  const items = useMemo(() => (list.data ? visibleItems(list.data.items, savedIds) : undefined), [list.data, savedIds]);
  const banner = useMemo(() => (items ? dropBanner(items) : null), [items]);
  const count = items?.length ?? 0;

  const heading = useRef<HTMLHeadingElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const removing = useRef<{ id: string; at: number } | null>(null);
  const [said, setSaid] = useState("");

  // Which card a heart or Remove was pressed on, to say so and to know where focus goes once the card has gone.
  const noteRemoval = (e: MouseEvent<HTMLUListElement>) => {
    const button = (e.target as Element).closest("button[aria-pressed='true'], button[data-remove]");
    const card = button?.closest<HTMLElement>("li[data-id]");
    if (!items || !card) return;
    const at = items.findIndex((i) => i.productId === card.dataset.id);
    if (at === -1) return;
    removing.current = { id: card.dataset.id!, at };
    setSaid(`${items[at]!.title} was removed from your wishlist.`);
  };
  // The focused button left with its card: focus moves on to the card now in its place (or the one before it, or the
  // heading when the list is empty), unless it has already gone somewhere else.
  useEffect(() => {
    const r = removing.current;
    if (!r || !items || items.some((i) => i.productId === r.id)) return;
    removing.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const cards = grid.current?.children;
    const next = cards && cards.length > 0 ? cards[Math.min(r.at, cards.length - 1)]?.querySelector("button") : null;
    (next ?? heading.current)?.focus();
  }, [items]);

  return (
    <>
      <title>Wishlist · Vendora</title>
      <div className="flex items-center gap-1 lg:gap-3">
        <Link
          to="/account"
          aria-label="Back to Account"
          className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted lg:hidden"
        >
          <Icon name="chevron-left" size={20} />
        </Link>
        <div className="flex flex-1 flex-col gap-1">
          <h1 ref={heading} tabIndex={-1} className="type-heading-h4 text-text-primary outline-none lg:type-heading-h1">
            Wishlist
            {count > 0 && <span className="lg:hidden"> ({count})</span>}
          </h1>
          {count > 0 && <p className="hidden type-body-s text-text-secondary lg:block">{wishlistSubtitle(count, emails.query.data?.priceDrops)}</p>}
        </div>
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>

      <EmailSwitch emails={emails} />

      {list.isPending && <LoadingGrid />}
      {/* A failed refresh keeps showing the list it has (the error is for a list that never loaded). */}
      {list.isError && !list.data && <LoadError what="your wishlist" onRetry={() => void list.refetch()} />}
      {items?.length === 0 && <Empty emailsOn={emails.query.data?.priceDrops ?? false} />}
      {items && items.length > 0 && (
        <>
          {banner && <PriceDrops banner={banner} onEnded={() => void list.refetch()} />}
          <h2 className="sr-only">{itemCount(count)}</h2>
          <ul ref={grid} className={GRID} onClickCapture={noteRemoval}>
            {items.map((item) => (
              <li key={item.productId} data-id={item.productId} className="flex">
                {item.available && item.card ? (
                  <ProductCard card={item.card} size="auto" priceDrop={item.priceDrop !== null} />
                ) : (
                  <Unavailable item={item} onRemove={() => toggle(item.productId, false)} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** Under the title, always (also when the list is empty): the email when something saved gets cheaper. */
function EmailSwitch({ emails }: { emails: ReturnType<typeof useEmailPreferences> }) {
  const { query } = emails;
  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-border-default bg-bg-page px-4 py-3.5 lg:px-6">
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="mail" size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p id="price-drop-emails" className="type-label-m text-text-primary">
          Price-drop emails
        </p>
        <p id="price-drop-note" className="type-body-xs text-text-secondary">
          An email when something you saved gets cheaper. At most one a day.
        </p>
        {query.isError && (
          <p id="price-drop-error" className="type-body-xs text-text-danger">
            We couldn't load this setting.
          </p>
        )}
        {emails.failed && (
          <p role="alert" className="type-body-xs text-text-danger">
            We couldn't change your price-drop emails. Check your connection and try again.
          </p>
        )}
      </div>
      {query.data ? (
        <Toggle checked={query.data.priceDrops} onCheckedChange={emails.set} aria-labelledby="price-drop-emails" aria-describedby="price-drop-note" />
      ) : query.isError ? (
        <Button variant="outline" size="s" onClick={() => void query.refetch()} aria-describedby="price-drop-error">
          Try again
        </Button>
      ) : (
        <Skeleton className="h-6 w-10 rounded-full" />
      )}
    </div>
  );
}

/** Figma's violet AI Alert: "Price drop on 2 saved items", one line per named item, and the deals' countdown. */
function PriceDrops({ banner, onEnded }: { banner: DropBanner; onEnded: () => void }) {
  const seconds = useCountdown(banner.endsAt);
  const ends = dealsEndText(seconds, banner.ending);
  // When a deal ends the prices change: ask the server again (a moment later, so its clock has passed the end too).
  const ended = banner.endsAt !== null && seconds === 0;
  const refresh = useEffectEvent(onEnded);
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => refresh(), 2000);
    return () => clearTimeout(timer);
  }, [ended, banner.endsAt]);
  return (
    <section aria-label="Price drops">
      <Alert
        tone="ai"
        title={
          <>
            Price drop on {banner.count} <span className="max-lg:hidden">saved </span>
            {banner.count === 1 ? "item" : "items"}
          </>
        }
      >
        <ul className="flex flex-col gap-0.5">
          {banner.lines.map((l) => (
            <li key={l.id} className="flex min-w-0 gap-1.5">
              <span className="truncate">{l.title}</span>{" "}
              <span className="shrink-0 text-text-secondary">
                now <span className="type-label-s text-text-primary">{l.now}</span> (was {l.was})
              </span>
            </li>
          ))}
          {banner.more > 0 && (
            <li className="text-text-secondary">
              and {banner.more} more {banner.more === 1 ? "item" : "items"}
            </li>
          )}
        </ul>
        {ends && <p className="mt-1 text-text-secondary">{ends}</p>}
      </Alert>
    </section>
  );
}

/** A saved product that's no longer sold: greyed, not a link, and a Remove button (it stays until removed). */
function Unavailable({ item, onRemove }: { item: WishlistItem; onRemove: () => void }) {
  return (
    <article className="flex w-full min-w-0 flex-col gap-3">
      <div className="aspect-square overflow-hidden rounded-lg bg-bg-subtle">
        {item.image?.url && <img src={item.image.url} alt="" width={1024} height={1024} loading="lazy" decoding="async" className={cn(SQUARE_PHOTO, "opacity-50 grayscale")} />}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <p className="max-w-full truncate type-body-xs text-text-muted">{item.store.name}</p>
        <h3 className="line-clamp-2 type-label-s text-text-secondary md:type-label-m">{item.title}</h3>
        <p className="type-body-xs text-text-primary">No longer available</p>
        <Button variant="outline" size="s" icon="trash" onClick={onRemove} aria-label={`Remove from wishlist: ${item.title}`} data-remove="">
          Remove
        </Button>
      </div>
    </article>
  );
}

function Empty({ emailsOn }: { emailsOn: boolean }) {
  return (
    <section aria-labelledby="empty-wishlist" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="heart" size={26} />
      </span>
      <h2 id="empty-wishlist" className="type-heading-h4 text-text-primary">
        Your wishlist is empty
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">
        Tap the heart on any product to save it here.
        {emailsOn && " We'll email you when it gets cheaper."}
      </p>
      <ButtonLink to="/" variant="primary">
        Start shopping
      </ButtonLink>
    </section>
  );
}
