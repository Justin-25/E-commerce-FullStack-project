import { Link } from "react-router";
import type { components } from "@/api/schema";
import { AddToCartButton } from "@/cart/AddToCartButton";
import { useToggleWishlist, useWishlistIds } from "@/catalog/useWishlist";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Rating } from "@/components/ui/Rating";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";

export type Card = components["schemas"]["ProductCard"];

/**
 * The badge on the photo: on the Wishlist a price drop since it was saved, else a deal's saving first, then Best seller
 * (the list's #1 says so), then New.
 */
function badgeOf(card: Card, rank1: boolean, priceDrop: boolean) {
  if (priceDrop) return <Badge variant="deal">Price drop</Badge>;
  if (rank1) return <Badge variant="bestseller">#1 Best seller</Badge>;
  if (card.badges.deal && card.savingsPercent > 0) return <Badge variant="deal">-{card.savingsPercent}%</Badge>;
  if (card.badges.bestseller) return <Badge variant="bestseller">Best seller</Badge>;
  if (card.badges.new) return <Badge variant="new">New</Badge>;
  return null;
}

/**
 * Figma "ProductCard" (Default 224 wide, Compact 173 on phones): the photo with its badge and the wishlist heart, the
 * store (verified), the title, rating, price (with the old price during a deal) and free delivery. The whole card opens
 * the product (the title's link covers it); the heart and the cart button sit on top. The cart button (F4a): a product
 * with one option adds it at once; with several it says "Choose options" and opens the product. Delivery dates aren't promised (decided in M4): only "Free delivery" when it reaches ₱999 on its own.
 * Size "auto" is Compact on phones and Default from tablets up (one grid for every screen, e.g. search results).
 * `priceDrop` (the Wishlist): cheaper now than when it was saved.
 * Cards side by side look the same (decided 2026-12-09): the name always takes 2 lines' space (longer ones end with
 * "…"), a product without reviews keeps the rating's space, and the button sits at the bottom. For that, each list puts
 * the card in a flex item (`li` with `flex`), so the card stretches to the row's height (no height: 100%, see photo.ts).
 */
export function ProductCard({
  card,
  size = "default",
  rank1 = false,
  priceDrop = false,
  className
}: {
  card: Card;
  size?: "default" | "compact" | "auto";
  rank1?: boolean;
  priceDrop?: boolean;
  className?: string;
}) {
  const compact = size === "compact";
  const saved = useWishlistIds().data?.includes(card.id) ?? false;
  const toggle = useToggleWishlist();
  const badge = badgeOf(card, rank1, priceDrop);
  return (
    <article className={cn("relative flex w-full min-w-0 flex-col gap-3", className)}>
      <div className="relative aspect-square overflow-hidden rounded-lg bg-bg-subtle">
        {card.image && (
          <img
            src={card.image.url}
            alt=""
            width={1024}
            height={1024}
            loading="lazy"
            decoding="async"
            className={SQUARE_PHOTO}
          />
        )}
        {badge && <span className="absolute left-2.5 top-2.5">{badge}</span>}
        <button
          type="button"
          aria-pressed={saved}
          aria-label={`Save to wishlist: ${card.title}`}
          onClick={() => toggle(card.id, !saved)}
          className="absolute right-2.5 top-2.5 z-10 flex size-8 items-center justify-center rounded-full bg-bg-page text-icon-primary inset-ring inset-ring-border-default hover:bg-bg-subtle"
        >
          <Icon name="heart" size={16} className={saved ? "text-icon-danger [&_path]:fill-current" : undefined} />
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="flex min-w-0 items-center gap-1 type-body-xs text-text-muted">
          <span className="truncate">{card.store.name}</span>
          <Icon name="badge-check" size={12} className="text-icon-ai" label="Verified seller" />
        </p>
        <h3 className={cn("line-clamp-2 min-h-[2lh] text-text-primary", compact ? "type-label-s" : size === "auto" ? "type-label-s md:type-label-m" : "type-label-m")}>
          <Link to={`/products/${card.id}`} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-border-focus hover:underline">
            {card.title}
          </Link>
        </h3>
        {/* The rating's line stays when there are no reviews yet, so prices line up across a row. */}
        <div className="flex min-h-[1lh] items-center type-label-s">{card.ratingCount > 0 && <Rating value={card.ratingAvg} count={card.ratingCount} />}</div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="type-price-m text-text-primary">
            <span className="sr-only">{card.compareAtCentavos ? "Now " : "Price "}</span>
            {peso(card.priceCentavos)}
          </span>
          {card.compareAtCentavos !== null && (
            <span className="type-body-xs text-text-muted line-through">
              <span className="sr-only">was </span>
              {peso(card.compareAtCentavos)}
            </span>
          )}
        </p>
        {/* Phones' compact cards have no delivery line (Figma), but "Sold out" shows on every size. */}
        {!card.inStock ? (
          <p className="type-body-xs text-text-muted">Sold out</p>
        ) : (
          !compact && card.freeDelivery && <p className={cn("type-body-xs text-text-success", size === "auto" && "max-md:hidden")}>Free delivery</p>
        )}
      </div>
      <CartButton card={card} size={size} />
    </article>
  );
}

/** Figma's card button: Primary, M (40) on Default cards, S (32) on Compact ones; "auto" follows the card (S on phones). */
function CartButton({ card, size }: { card: Card; size: "default" | "compact" | "auto" }) {
  const look = size === "compact" ? "s" : "m";
  const phones = size === "auto" ? "max-md:h-8 max-md:px-3 max-md:type-label-s" : undefined;
  // mt-auto: at the bottom, so the buttons of a row line up whatever the titles' length.
  if (card.onlyVariantId)
    return <AddToCartButton variantId={card.onlyVariantId} title={card.title} size={look} disabled={!card.inStock} className="mt-auto" buttonClassName={phones} />;
  if (!card.inStock)
    return (
      <Button size={look} fullWidth disabled className={cn("mt-auto", phones)} aria-label={`Sold out: ${card.title}`}>
        Choose options
      </Button>
    );
  return (
    <ButtonLink to={`/products/${card.id}`} size={look} fullWidth aria-label={`Choose options: ${card.title}`} className={cn("relative z-10 mt-auto", phones)}>
      Choose options
    </ButtonLink>
  );
}
