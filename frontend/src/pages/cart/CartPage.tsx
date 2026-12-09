import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { mergeNoticeKey, useMergeNotice, type MergeNotice } from "@/cart/mergeNotice";
import { EMPTY_CART, useCart, type Cart } from "@/cart/useCart";
import { ProductCard } from "@/components/catalog/ProductCard";
import { SectionHeader } from "@/components/catalog/CatalogParts";
import { Icon } from "@/components/icons/Icon";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { Reveal } from "@/lib/motion";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { PHONE_BAR } from "@/pages/account/addresses/addressesApi";
import { useRecommendations } from "./cartApi";
import { BuyerProtection, FreeDeliveryBanner, OrderSummary, StorePackage } from "./CartParts";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * /cart (Figma "Cart": desktop 1440, phone 390). One package per store with its lines, the free-delivery nudge, the
 * order summary and "Recommended for you". Phones keep the site header and tab bar (decided for F4a) with Figma's
 * "Total · Checkout" bar above the tabs. Signed out, it's the browser's cart (merged into the account at sign-in).
 */
export default function CartPage() {
  const desktop = useMediaQuery(DESKTOP);
  const cart = useCart();
  return (
    <div className={cn(CONTAINER, "flex flex-col gap-6 pb-16 pt-6 lg:gap-8 lg:pt-10")}>
      <title>Your cart · Vendora</title>
      {cart.data ? (
        cart.data.groups.length ? (
          <CartView cart={cart.data} desktop={desktop} />
        ) : (
          <EmptyCart />
        )
      ) : cart.isError ? (
        <>
          <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">Your cart</h1>
          <Alert
            tone="danger"
            title="We couldn't load your cart"
            action={
              <Button variant="outline" size="s" onClick={() => void cart.refetch()}>
                Try again
              </Button>
            }
          >
            Check your connection and try again.
          </Alert>
        </>
      ) : (
        <CartLoading />
      )}
    </div>
  );
}

function CartView({ cart, desktop }: { cart: Cart; desktop: boolean }) {
  const lines = cart.groups.reduce((n, g) => n + g.items.length, 0);
  const sellers = cart.groups.length;
  const checkout = useCheckout(cart);
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="type-heading-h2 text-text-primary lg:type-heading-h1">Your cart</h1>
        <p className="type-body-m text-text-secondary">
          {desktop ? `${plural(lines, "item")} from ${plural(sellers, "seller")}` : `${plural(lines, "item")} · ${plural(sellers, "seller")}`}
        </p>
      </div>
      <MergeNoticeAlert />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_384px] lg:items-start lg:gap-8 max-lg:-mx-4 max-lg:bg-bg-subtle max-lg:px-4 max-lg:py-4 md:max-lg:-mx-6 md:max-lg:px-6">
        <div className="flex min-w-0 flex-col gap-5">
          <FreeDeliveryBanner cart={cart} desktop={desktop} />
          {cart.groups.map((group) => (
            <StorePackage key={group.store.slug} group={group} desktop={desktop} />
          ))}
        </div>
        <div className="flex flex-col gap-5 lg:sticky lg:top-6">
          <OrderSummary cart={cart} desktop={desktop}>
            {desktop && (
              <>
                <CheckoutBlocked cart={cart} />
                <Button size="l" icon="lock" fullWidth disabled={!cart.summary.canCheckout} onClick={checkout.start}>
                  Proceed to checkout
                </Button>
                <p className="flex items-center justify-center gap-1.5 type-body-xs text-text-secondary">
                  <Icon name="shield-check" size={14} className="text-icon-success" />
                  Secure checkout · Payments by PayMongo
                </p>
              </>
            )}
          </OrderSummary>
          {desktop && <BuyerProtection />}
        </div>
      </div>

      <Recommended cart={cart} desktop={desktop} />

      {!desktop && (
        <div className={cn(PHONE_BAR, "flex flex-col gap-2")}>
          <CheckoutBlocked cart={cart} />
          <div className="flex items-center gap-4">
            <p className="flex shrink-0 flex-col">
              <span className="type-body-xs text-text-secondary">Total</span>
              <span className="type-price-l text-text-primary">{peso(cart.summary.totalCentavos)}</span>
            </p>
            {/* flex-1, not full width: next to the total, 100% would push the bar past the screen. */}
            <Button size="l" icon="lock" className="min-w-0 flex-1" disabled={!cart.summary.canCheckout} onClick={checkout.start}>
              Checkout
            </Button>
          </div>
        </div>
      )}
      {checkout.notice}
    </>
  );
}

/** Why checkout is off: something in the cart needs attention first (the lines say what). */
function CheckoutBlocked({ cart }: { cart: Cart }) {
  if (cart.summary.canCheckout || cart.summary.issueCount === 0) return null;
  return (
    <p role="status" className="type-body-xs text-text-warning">
      {cart.summary.issueCount === 1 ? "1 item needs attention" : `${cart.summary.issueCount} items need attention`} before you can check out.
    </p>
  );
}

/**
 * "Proceed to checkout" until the Checkout page arrives (F4b, decided for F4a): signed out → sign in, then back here;
 * signed in → the shared Modal says checkout comes in the next update.
 */
function useCheckout(cart: Cart) {
  const me = useMe().data;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return {
    start: () => {
      if (!cart.summary.canCheckout) return;
      if (!me) return void navigate(withNext("/sign-in", "/cart"));
      setOpen(true);
    },
    notice: (
      <Modal
        open={open}
        onOpenChange={setOpen}
        icon="lock"
        title="Checkout is coming next"
        description="Paying for your cart arrives in the next update of Vendora. Your cart is saved to your account, so nothing is lost."
      />
    )
  };
}

/** Items from before signing in that couldn't all be added (sold out, no longer sold, or fewer left). Once, dismissible. */
function MergeNoticeAlert() {
  const notice = useMergeNotice().data;
  const client = useQueryClient();
  if (!notice) return null;
  return (
    <Alert
      tone="info"
      role="status"
      title="We updated your cart"
      action={
        <Button variant="ghost" size="s" onClick={() => client.setQueryData<MergeNotice>(mergeNoticeKey, () => null)}>
          OK
        </Button>
      }
    >
      {notice.changed === 1 ? "1 item from before you signed in" : `${notice.changed} items from before you signed in`} couldn't be added as they were (sold out, no
      longer sold, or fewer left).
    </Alert>
  );
}

const BASED_ON = { cart: "Based on your cart", you: "Picked for you", popular: "Popular right now" } as const;

/** "Recommended for you" (GET /cart/recommendations): 5 across on desktop, a row to swipe on phones (like the Product page). */
function Recommended({ cart, desktop }: { cart: Cart | undefined; desktop: boolean }) {
  const recs = useRecommendations(cart).data;
  if (!recs?.items.length) return null;
  const seeAll = recs.seeAll ? { to: `/search?category=${encodeURIComponent(recs.seeAll.categorySlug)}`, label: "See all" } : undefined;
  return (
    <Reveal as="section" aria-labelledby="recommended-title" className="flex flex-col gap-5 pt-4 lg:pt-6">
      <SectionHeader id="recommended-title" title="Recommended for you" subtitle={BASED_ON[recs.basedOn]} link={seeAll} />
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0">
        {recs.items.map((card) => (
          <li key={card.id} className="flex w-40 shrink-0 md:w-56 lg:w-auto">
            <ProductCard card={card} size={desktop ? "default" : "compact"} className="w-full" />
          </li>
        ))}
      </ul>
    </Reveal>
  );
}

/**
 * The empty cart. Figma draws it for phones ("Empty Cart — Mobile"); the same block is centred on desktop. Below it,
 * "Recommended for you" (popular picks) so the page isn't a dead end.
 */
function EmptyCart() {
  const me = useMe().data;
  const desktop = useMediaQuery(DESKTOP);
  return (
    <>
      <h1 className="sr-only">Your cart</h1>
      <MergeNoticeAlert />
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-10 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-bg-subtle">
          <Icon name="cart" size={36} className="text-icon-secondary" />
        </span>
        <h2 className="type-heading-h3 text-text-primary">Your cart is empty</h2>
        <p className="type-body-m text-text-secondary">
          {me ? "Find something you love: today's deals, best sellers and new arrivals are waiting." : "Sign in to see the cart you saved on your account, or start shopping."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink to="/" size="l">
            Start shopping
          </ButtonLink>
          {!me && (
            <ButtonLink to={withNext("/sign-in", "/cart")} variant="outline" size="l">
              Sign in
            </ButtonLink>
          )}
        </div>
      </div>
      <Recommended cart={EMPTY_CART} desktop={desktop} />
    </>
  );
}

function CartLoading() {
  return (
    <div aria-busy="true" aria-label="Loading your cart" className="flex flex-col gap-6">
      <Skeleton className="h-10 w-56" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_384px] lg:gap-8">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}
