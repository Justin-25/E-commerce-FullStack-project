import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useAssistant } from "@/app/assistantContext";
import { AddToCartButton } from "@/cart/AddToCartButton";
import { BuyNowButton } from "@/cart/BuyNowButton";
import { CART_MAX_QUANTITY } from "@/cart/guestCart";
import { useToggleWishlist, useWishlistIds } from "@/catalog/useWishlist";
import { Icon } from "@/components/icons/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { PHONE_BAR } from "@/pages/account/addresses/addressesApi";
import { peso } from "@/lib/money";
import { useCountdown } from "@/lib/useCountdown";
import { clockText, deliveryRows, sellerLine, stockLine, type Product, type Variant } from "./productState";

const count = new Intl.NumberFormat("en-PH");

/** "₱7,499 ₱9,999 [Save ₱2,500]" and, during a deal, "Deal ends in 08:42:19" (for the option shown). */
export function PriceBlock({ variant, onDealEnd }: { variant: Variant; onDealEnd: () => void }) {
  const deal = variant.compareAtCentavos !== null;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="type-price-xl text-text-primary">
          <span className="sr-only">{deal ? "Now " : "Price "}</span>
          {peso(variant.priceCentavos)}
        </span>
        {deal && (
          <span className="type-body-l text-text-muted line-through">
            <span className="sr-only">was </span>
            {peso(variant.compareAtCentavos!)}
          </span>
        )}
        {deal && variant.savingsCentavos > 0 && <Badge variant="deal">Save {peso(variant.savingsCentavos)}</Badge>}
      </p>
      {deal && variant.saleEndsAt && <DealCountdown key={variant.saleEndsAt} until={new Date(variant.saleEndsAt).getTime()} onEnd={onDealEnd} />}
    </div>
  );
}

function DealCountdown({ until, onEnd }: { until: number; onEnd: () => void }) {
  const left = useCountdown(until);
  const ended = left === 0;
  // When the deal ends, ask for the product again (a moment later, so the server's clock has passed it too): the
  // normal price comes back and this line goes away. The page passes onEnd with a fixed identity (useCallback).
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(onEnd, 2000);
    return () => clearTimeout(timer);
  }, [ended, onEnd]);
  return (
    <p className="flex items-center gap-1.5 type-label-s text-text-danger">
      <Icon name="clock" size={16} />
      {ended ? "Deal ending now" : `Deal ends in ${clockText(left)}`}
    </p>
  );
}

/**
 * The options ("Color: Midnight Black"), as name buttons: the API gives option names only, and they can be sizes as well
 * as colours (decided 2026-12-05). Real radio buttons underneath, so arrow keys move between them. A sold-out option can
 * still be chosen (the page then says so); its button is greyed.
 */
export function VariantPicker({ product, variant, onPick }: { product: Product; variant: Variant; onPick: (id: string) => void }) {
  const group = useId();
  if (product.variants.length < 2) return null;
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-3 type-body-s text-text-secondary">
        {product.variantLabel || "Option"}: <span className="type-label-m text-text-primary">{variant.name}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {product.variants.map((v) => {
          const checked = v.id === variant.id;
          const soldOut = v.stock.status === "out_of_stock";
          return (
            <label
              key={v.id}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center gap-2 rounded-md px-4 type-label-m",
                "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-border-focus",
                checked ? "bg-bg-subtle inset-ring-2 inset-ring-border-focus" : "bg-bg-page inset-ring inset-ring-border-default hover:bg-bg-subtle",
                soldOut ? "text-text-muted" : "text-text-primary"
              )}
            >
              <input type="radio" name={group} value={v.id} checked={checked} onChange={() => onPick(v.id)} className="sr-only" />
              {v.name}
              {soldOut && <span className="type-body-xs">Sold out</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function StockLine({ variant }: { variant: Variant }) {
  const stock = stockLine(variant);
  return (
    <p className={cn("type-label-m", stock.tone === "success" ? "text-text-success" : stock.tone === "warning" ? "text-text-warning" : "text-text-muted")}>{stock.text}</p>
  );
}

/**
 * Figma's buy box. Desktop: under the stock line, the quantity (− 1 +, 48 tall here), Add to cart and Buy now. Phones
 * and tablets: both buttons in a bar kept above the tab bar (Figma draws it at the bottom of the phone page). Keyed by
 * the option where it's used, so choosing another option starts again at 1.
 */
export function BuyBox({ product, variant, desktop }: { product: Product; variant: Variant; desktop: boolean }) {
  const [quantity, setQuantity] = useState(1);
  const soldOut = variant.stock.status === "out_of_stock";
  const max = variant.stock.status === "low_stock" && variant.stock.left ? variant.stock.left : CART_MAX_QUANTITY;
  if (desktop)
    return (
      <div className="flex items-start gap-3">
        <QuantityStepper value={Math.min(quantity, max)} onChange={setQuantity} max={max} disabled={soldOut} label={`Quantity of ${product.title}`} className="h-12" />
        <AddToCartButton variantId={variant.id} quantity={Math.min(quantity, max)} title={product.title} size="l" disabled={soldOut} className="flex-1" />
        <BuyNowButton variantId={variant.id} quantity={Math.min(quantity, max)} size="l" disabled={soldOut} className="flex-1" />
      </div>
    );
  return (
    <div className={cn(PHONE_BAR, "flex items-start gap-3")}>
      <AddToCartButton variantId={variant.id} title={product.title} size="l" icon="cart" disabled={soldOut} className="min-w-0 flex-1" />
      <BuyNowButton variantId={variant.id} size="l" disabled={soldOut} className="min-w-0 flex-1" />
    </div>
  );
}

/** Figma's delivery box: delivery, returns and buyer protection (phones: shorter, as drawn). */
export function DeliveryBox({ product, variant, desktop }: { product: Product; variant: Variant; desktop: boolean }) {
  return (
    <ul aria-label="Delivery and returns" className="flex flex-col gap-4 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default max-lg:bg-bg-subtle max-lg:inset-ring-0">
      {deliveryRows(product, variant).map((row) => (
        <li key={row.icon} className="flex gap-3">
          <Icon name={row.icon} size={20} className="mt-0.5 shrink-0 text-icon-primary" />
          <span className="flex flex-col gap-0.5">
            <span className="type-label-m text-text-primary">{!desktop && row.phoneTitle ? row.phoneTitle : row.title}</span>
            {(desktop || row.phoneDetail !== false) && <span className={cn("type-body-xs", row.icon === "truck" ? "text-text-success" : "text-text-secondary")}>{row.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Sold by SoundCraft Audio ✓ · ★ 4.9 · 98% positive · Ships from Manila", Visit store. ("Ask seller" has no API yet.) */
export function SellerCard({ store, children }: { store: Product["store"]; children?: ReactNode }) {
  const line = sellerLine(store);
  return (
    <section aria-label="Seller" className="flex flex-col gap-3">
      <div className="flex items-center gap-4 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default">
        <Avatar name={store.name ?? ""} src={store.logoUrl} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="flex min-w-0 items-center gap-1 type-label-m text-text-primary">
            <span className="min-w-0 break-words">Sold by {store.name}</span>
            {store.verified && <Icon name="badge-check" size={16} className="shrink-0 text-icon-ai" label="Verified seller" />}
          </p>
          {line && <p className="type-body-xs text-text-secondary">{line}</p>}
        </div>
        <ButtonLink to={`/stores/${store.slug}`} variant="outline" size="s">
          Visit store
        </ButtonLink>
      </div>
      {children}
    </section>
  );
}

/** "Visit the SoundCraft Audio store ✓" above the title (phones: just the name). */
export function StoreLink({ store, desktop }: { store: Product["store"]; desktop: boolean }) {
  return (
    <Link to={`/stores/${store.slug}`} className="flex items-center gap-1.5 self-start rounded-sm type-body-s text-text-secondary hover:text-text-primary hover:underline">
      <Icon name="store" size={16} className="text-icon-secondary" />
      {desktop ? `Visit the ${store.name} store` : store.name}
      {store.verified && <Icon name="badge-check" size={16} className="text-icon-ai" label="Verified seller" />}
    </Link>
  );
}

const IDEAS = ["What do buyers say?", "Is it good value?", "Anything similar for less?"];

/**
 * Figma's "Ask about this product" card: an idea or your own question opens Vendora AI and is asked at once, in a chat
 * that knows which product this is.
 */
export function AskAboutProduct({ productId, reviewCount, desktop }: { productId: string; reviewCount: number; desktop: boolean }) {
  const assistant = useAssistant();
  const box = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl bg-bg-ai-subtle p-5 inset-ring inset-ring-border-ai">
      <h2 id={id} className="flex items-center gap-2 type-label-m text-text-ai">
        <Icon name="sparkles" size={18} />
        Ask about this product
      </h2>
      {desktop && (
        <p className="type-body-xs text-text-secondary">
          {reviewCount > 0 ? `Answers use this product's details, specs and ${count.format(reviewCount)} customer reviews.` : "Answers use this product's details and specs."}
        </p>
      )}
      <ul className="-mx-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
        {IDEAS.map((idea) => (
          <li key={idea}>
            <Chip ai onClick={() => assistant.ask(idea, { productId })}>
              {idea}
            </Chip>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const input = box.current;
          const question = input?.value.trim();
          if (!input || !question) return input?.focus();
          assistant.ask(question, { productId });
          input.value = "";
        }}
        className="flex h-12 items-center gap-2 rounded-lg bg-bg-page pl-4 pr-1.5 inset-ring inset-ring-border-default focus-within:inset-ring-2 focus-within:inset-ring-border-focus"
      >
        <input ref={box} maxLength={1000} enterKeyHint="send" aria-label="Ask about this product" placeholder="Ask anything about this item…" className="h-full min-w-0 flex-1 bg-transparent type-body-s text-text-primary outline-none placeholder:text-text-muted" />
        <button type="submit" aria-label="Send" className="flex size-9 shrink-0 items-center justify-center rounded-md bg-bg-ai text-icon-inverse hover:bg-bg-ai/90">
          <Icon name="send" size={18} />
        </button>
      </form>
    </section>
  );
}

/** The heart on the photo: the same saved list as every product card (signed out, it asks to sign in). */
export function SaveButton({ product }: { product: Product }) {
  const saved = useWishlistIds().data?.includes(product.id) ?? false;
  const toggle = useToggleWishlist();
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label="Save to wishlist"
      title="Save to wishlist"
      onClick={() => toggle(product.id, !saved)}
      className="flex size-10 items-center justify-center rounded-full bg-bg-page text-icon-primary shadow-sm inset-ring inset-ring-border-default hover:bg-bg-subtle"
    >
      <Icon name="heart" size={20} className={saved ? "text-icon-danger [&_path]:fill-current" : undefined} />
    </button>
  );
}

/**
 * Share: phones open their own share sheet; elsewhere the page's link is copied and "Link copied" shows for a moment
 * (a status line, so screen readers hear it too).
 */
export function ShareButton({ title }: { title: string }) {
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = (text: string) => {
    setNote(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(null), 2500);
  };
  const share = async () => {
    const url = window.location.href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closed without sharing: nothing to say.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      say("Couldn't copy the link");
    }
  };
  return (
    <div className="relative flex">
      <button
        type="button"
        aria-label="Share"
        title="Share"
        onClick={() => void share()}
        className="flex size-10 items-center justify-center rounded-full bg-bg-page text-icon-primary shadow-sm inset-ring inset-ring-border-default hover:bg-bg-subtle"
      >
        <Icon name="share" size={20} />
      </button>
      <span role="status" className={note ? "absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-bg-inverse px-2.5 py-1 type-label-s text-text-inverse" : "sr-only"}>
        {note ?? ""}
      </span>
    </div>
  );
}

/** "About this item": the seller's points with check marks (Figma). */
export function AboutItem({ lines }: { lines: string[] }) {
  if (lines.length === 0) return <p className="type-body-m text-text-secondary">The seller hasn&apos;t added a description yet.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {lines.map((line, i) => (
        <li key={i} className="flex gap-3 type-body-m text-text-primary">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-icon-success" />
          {line}
        </li>
      ))}
    </ul>
  );
}

/** Figma's specifications table: label on the left, value on the right, every other row tinted. */
export function SpecsTable({ specs, labelledBy }: { specs: Product["specs"]; labelledBy?: string }) {
  if (specs.length === 0) return <p className="type-body-m text-text-secondary">The seller hasn&apos;t listed specifications.</p>;
  return (
    <div className="overflow-hidden rounded-xl inset-ring inset-ring-border-default">
      <table aria-labelledby={labelledBy} className="w-full border-collapse text-left">
        <tbody>
          {specs.map((s, i) => (
            <tr key={`${s.label}-${i}`} className={i % 2 === 0 ? "bg-bg-subtle" : "bg-bg-page"}>
              <th scope="row" className="w-2/5 px-4 py-3.5 lg:w-1/4 align-top type-label-s text-text-secondary">
                {s.label}
              </th>
              <td className="px-4 py-3.5 type-body-s text-text-primary">{s.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phones' sections that open and close (Figma: About this item, Specifications, Reviews). */
export function Fold({ title, summary, defaultOpen = false, children }: { title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-border-default">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-4 py-5 text-left">
          <span className="flex flex-col gap-0.5">
            <span className="type-heading-h4 text-text-primary">{title}</span>
            {summary && <span className="type-body-s text-text-secondary">{summary}</span>}
          </span>
          <Icon name="chevron-down" size={22} className={cn("shrink-0 text-icon-primary transition-transform duration-200 ease-vendora", open && "rotate-180")} />
        </button>
      </h2>
      <div id={id} hidden={!open} className="pb-6">
        {children}
      </div>
    </section>
  );
}

export function ProductLoading() {
  return (
    <div aria-busy className="grid gap-8 md:grid-cols-2 lg:grid-cols-[minmax(0,640fr)_minmax(0,512fr)] lg:gap-12">
      <span className="sr-only">Loading the product…</span>
      <Skeleton className="aspect-square rounded-xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-5 w-56" />
        <Skeleton className="mt-4 h-10 w-40" />
        <Skeleton className="mt-4 h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
