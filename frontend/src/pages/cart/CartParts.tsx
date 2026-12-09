import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "@/api/client";
import { safeNext, withNext } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { useRemoveLine, useSetQuantity, type Cart, type CartGroup, type CartLine } from "@/cart/useCart";
import { Icon } from "@/components/icons/Icon";
import { Button, IconButton } from "@/components/ui/Button";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";
import { useMoveToWishlist } from "./cartApi";

/**
 * Figma "Add ₱100 more from Glow Lab to unlock free delivery" with its progress bar: the package closest to free
 * delivery (₱999 per store). Hidden when every package already has it.
 */
export function FreeDeliveryBanner({ cart, desktop }: { cart: Cart; desktop: boolean }) {
  const next = cart.groups
    .filter((g) => g.subtotalCentavos > 0 && !g.freeDelivery.qualifies)
    .sort((a, b) => a.freeDelivery.remainingCentavos - b.freeDelivery.remainingCentavos)[0];
  if (!next) return null;
  const { remainingCentavos, thresholdCentavos } = next.freeDelivery;
  const done = Math.min(1, next.subtotalCentavos / thresholdCentavos);
  const text = desktop ? `Add ${peso(remainingCentavos)} more from ${next.store.name} to unlock free delivery` : `Add ${peso(remainingCentavos)} from ${next.store.name} for free delivery`;
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-bg-success-subtle px-5 py-4">
      <p className="flex items-center gap-2.5 type-label-m text-text-primary">
        <Icon name="truck" size={20} className="shrink-0 text-icon-success" />
        {text}
      </p>
      <div role="progressbar" aria-label={`Towards free delivery from ${next.store.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)} className="h-2 overflow-hidden rounded-full bg-bg-page">
        {/* scaleX, not width: only opacity and transform are animated (CLAUDE.md). */}
        <div className="h-full origin-left rounded-full bg-bg-success transition-transform duration-300 ease-vendora" style={{ transform: `scaleX(${done})` }} />
      </div>
    </div>
  );
}

/** "Free delivery" or "Delivery ₱49" for a store's package (no dates are promised: decided in M5). */
function packageDelivery(group: CartGroup) {
  if (group.subtotalCentavos === 0) return null;
  return group.freeDelivery.qualifies ? (
    <span className="type-label-s text-text-success">Free delivery</span>
  ) : (
    <span className="type-label-s text-text-secondary">Delivery {peso(group.deliveryCentavos)}</span>
  );
}

/** One store's package (Figma: a card with the store's name, verified, and its delivery). */
export function StorePackage({ group, desktop }: { group: CartGroup; desktop: boolean }) {
  return (
    <section aria-label={`From ${group.store.name}`} className="overflow-hidden rounded-xl bg-bg-page inset-ring inset-ring-border-default max-lg:inset-ring-0">
      <header className="flex items-center justify-between gap-3 border-b border-border-default bg-bg-subtle px-5 py-3.5 max-lg:bg-bg-page">
        <Link to={`/stores/${group.store.slug}`} className="flex min-w-0 items-center gap-2 type-label-l text-text-primary hover:underline">
          <Icon name="store" size={18} className="shrink-0" />
          <span className="truncate">{group.store.name}</span>
          <Icon name="badge-check" size={16} className="shrink-0 text-icon-ai" label="Verified seller" />
        </Link>
        {packageDelivery(group)}
      </header>
      <ul className="divide-y divide-border-default max-lg:divide-y-0">
        {group.items.map((line) => (
          <li key={line.variantId}>
            <Line line={line} desktop={desktop} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a line needs before checkout (or a heads-up): in the shopper's words. */
function lineNote(line: CartLine): { text: string; tone: "success" | "warning" | "danger" } {
  if (line.issue === "unavailable") return { text: "No longer available. Remove it to check out.", tone: "danger" };
  if (line.issue === "out_of_stock") return { text: "Sold out. Remove it to check out.", tone: "danger" };
  if (line.issue === "not_enough_stock") return { text: `Only ${line.maxQuantity} left. Lower the quantity to check out.`, tone: "warning" };
  if (line.stock.status === "low_stock" && line.stock.left) return { text: `Only ${line.stock.left} left`, tone: "warning" };
  return { text: "In stock", tone: "success" };
}

const TONE = { success: "text-text-success", warning: "text-text-warning", danger: "text-text-danger" } as const;

/**
 * A line (Figma): photo, title, option, stock, the quantity, "Save for later" and "Remove", and the price for the
 * quantity (with the old price during a deal). Phones (Figma): the price under the option and only a bin icon.
 */
function Line({ line, desktop }: { line: CartLine; desktop: boolean }) {
  const me = useMe().data;
  const navigate = useNavigate();
  const remove = useRemoveLine();
  const setQuantity = useSetQuantity();
  const move = useMoveToWishlist();
  // The stepper moves at once; the API's answer then confirms it (or the error puts it back).
  const [shown, setShown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const quantity = shown ?? line.quantity;
  const busy = remove.isPending || move.isPending;
  const note = lineNote(line);
  const blocked = line.issue === "unavailable" || line.issue === "out_of_stock";
  const each = line.quantity > 1 ? ` · ${peso(line.unitPriceCentavos)} each` : "";
  // The option too: two options of one product can be in the cart, and each button must say which line it acts on.
  const name = `${line.title} (${line.variantName})`;

  const change = (wanted: number) => {
    // More than are left (the API refuses any quantity above the stock): "−" goes straight to what can be bought.
    const q = wanted < quantity && wanted > line.maxQuantity && line.maxQuantity > 0 ? line.maxQuantity : wanted;
    setError(null);
    setShown(q);
    setQuantity.mutate(
      { variantId: line.variantId, quantity: q },
      {
        onSuccess: () => setShown(null),
        onError: (err) => {
          setShown(null);
          setError(err.message);
        }
      }
    );
  };
  const onRemove = () => {
    setError(null);
    remove.mutate(line.variantId, { onError: (err) => setError(err.message) });
  };
  const onSave = () => {
    if (!me) return void navigate(withNext("/sign-in", safeNext("/cart")));
    setError(null);
    // A full wishlist (409) is explained in the shared Modal (useMoveToWishlist), not again under the line.
    move.mutate({ productId: line.productId, variantId: line.variantId }, { onError: (err) => !(err instanceof ApiError && err.status === 409) && setError(err.message) });
  };

  const price = (
    <p className={cn("flex items-baseline gap-2", desktop && "flex-col items-end gap-0.5")}>
      <span className={cn("text-text-primary", desktop ? "type-price-l" : "type-price-m")}>{peso(line.lineTotalCentavos)}</span>
      {line.compareAtCentavos !== null && (
        <span className="type-body-s text-text-muted line-through">
          <span className="sr-only">was </span>
          {peso(line.compareAtCentavos * line.quantity)}
        </span>
      )}
    </p>
  );

  return (
    <div aria-busy={busy || undefined} className={cn("flex gap-4 p-5 transition-opacity duration-150", busy && "opacity-50", blocked && "[&_img]:grayscale")}>
      <Link to={`/products/${line.productId}?variant=${line.variantId}`} tabIndex={-1} aria-hidden className="shrink-0">
        <span className="block size-20 overflow-hidden rounded-lg bg-bg-subtle lg:size-28">
          {line.image && <img src={line.image.url} alt="" width={224} height={224} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
        </span>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="line-clamp-2 type-label-m text-text-primary lg:type-label-l">
              <Link to={`/products/${line.productId}?variant=${line.variantId}`} className="hover:underline">
                {line.title}
              </Link>
            </h3>
            <p className="type-body-s text-text-secondary">
              {line.variantName}
              {each}
            </p>
          </div>
          {desktop && price}
        </div>
        {!desktop && price}
        {/* Phones (Figma): no "In stock", only what needs attention. */}
        {(desktop || note.tone !== "success") && <p className={cn("type-label-s", TONE[note.tone])}>{note.text}</p>}
        {line.priceChange && (
          <p className="type-body-xs text-text-secondary">
            Price changed since you added it: was {peso(line.priceChange.fromCentavos)}, now {peso(line.priceChange.toCentavos)}.
          </p>
        )}
        <div className="mt-1 flex items-center gap-4">
          {!blocked && (
            <QuantityStepper value={quantity} onChange={change} max={Math.max(line.maxQuantity, quantity)} label={`Quantity of ${name}`} disabled={busy} />
          )}
          {desktop ? (
            <>
              <Button variant="ghost" size="s" icon="heart" onClick={onSave} disabled={busy} aria-label={`Save for later: ${name}`}>
                Save for later
              </Button>
              <Button variant="ghost" size="s" icon="trash" onClick={onRemove} disabled={busy} aria-label={`Remove ${name}`}>
                Remove
              </Button>
            </>
          ) : (
            <IconButton icon="trash" label={`Remove ${name}`} size="s" onClick={onRemove} disabled={busy} className="ml-auto" />
          )}
        </div>
        {error && (
          <p role="alert" className="type-body-xs text-text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** "Order summary" (Figma): subtotal, delivery, savings, VAT included, total; the Promo code box is hidden (no vouchers yet, M5). */
export function OrderSummary({ cart, desktop, children }: { cart: Cart; desktop: boolean; children?: ReactNode }) {
  const { summary } = cart;
  const row = "flex items-center justify-between gap-4 type-body-m";
  return (
    <section aria-labelledby="summary-title" className="flex flex-col gap-4 rounded-xl bg-bg-page p-6 inset-ring inset-ring-border-default max-lg:inset-ring-0">
      <h2 id="summary-title" className="type-heading-h4 text-text-primary">
        Order summary
      </h2>
      <dl className="flex flex-col gap-3">
        <div className={row}>
          <dt className="text-text-secondary">
            Subtotal ({summary.itemCount} {summary.itemCount === 1 ? "item" : "items"})
          </dt>
          <dd className="type-label-m text-text-primary">{peso(summary.subtotalCentavos)}</dd>
        </div>
        <div className={row}>
          <dt className="text-text-secondary">Delivery</dt>
          <dd className="type-label-m text-text-primary">{summary.deliveryCentavos === 0 && summary.itemCount > 0 ? "Free" : peso(summary.deliveryCentavos)}</dd>
        </div>
        {summary.savingsCentavos > 0 && (
          <div className={row}>
            <dt className="text-text-secondary">You saved</dt>
            <dd className="type-label-m text-text-success">−{peso(summary.savingsCentavos)}</dd>
          </div>
        )}
        {desktop && (
          <div className={row}>
            <dt className="text-text-secondary">VAT (12%)</dt>
            <dd className="type-label-m text-text-primary">Included</dd>
          </div>
        )}
        {desktop && (
          <div className="flex items-center justify-between gap-4 border-t border-border-default pt-4">
            <dt className="type-label-l text-text-primary">Total</dt>
            <dd className="type-price-l text-text-primary">{peso(summary.totalCentavos)}</dd>
          </div>
        )}
      </dl>
      {children}
    </section>
  );
}

/** Figma's note under the summary. */
export function BuyerProtection() {
  return (
    <div className="flex gap-3 rounded-xl bg-bg-subtle p-4">
      <Icon name="shield-check" size={20} className="mt-0.5 shrink-0 text-icon-primary" />
      <p className="flex flex-col gap-0.5">
        <span className="type-label-s text-text-primary">Vendora buyer protection</span>
        <span className="type-body-xs text-text-secondary">Every seller, every order. Get what you ordered or your money back.</span>
      </p>
    </div>
  );
}
