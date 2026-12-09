import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RadioCards } from "@/components/ui/RadioCards";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";
import { formatPhone, addressTitle, type Address } from "@/pages/account/addresses/addressUtils";
import { linkClass } from "@/pages/auth/linkStyle";
import { METHOD_ORDER, METHODS, type CheckoutSummary, type DeliveryOption, type PaymentMethod } from "./checkoutApi";
import { addressLine, arrivesText, deliveryText, feeText } from "./checkoutState";

export type Package = CheckoutSummary["packages"][number];

/** Figma's card: white, 1 px border, radius 16. */
export const CARD_BASE = "rounded-xl bg-bg-page inset-ring inset-ring-border-default";
/** …with 24 padding on desktops, 16 on phones. */
export const CARD = `${CARD_BASE} p-4 lg:p-6`;

/** "✓ Cart — 2 Checkout — 3 Confirmation" (Figma's progress; 40 px lines on desktops, 16 on phones). */
export function Steps() {
  const steps = [
    { label: "Cart", state: "done" },
    { label: "Checkout", state: "current" },
    { label: "Confirmation", state: "todo" }
  ] as const;
  return (
    <ol aria-label="Checkout progress" className="flex items-center gap-2 lg:gap-3">
      {steps.map((s, i) => (
        <li key={s.label} aria-current={s.state === "current" ? "step" : undefined} className="flex items-center gap-2 lg:gap-3">
          <span className="flex items-center gap-2">
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full type-label-xs",
                s.state === "done" ? "bg-bg-success text-text-inverse" : s.state === "current" ? "bg-bg-inverse text-text-inverse" : "bg-bg-muted text-text-secondary"
              )}
            >
              {s.state === "done" ? <Icon name="check" size={14} /> : i + 1}
            </span>
            <span className={s.state === "todo" ? "type-body-s text-text-secondary" : "type-label-s text-text-primary"}>
              {s.label}
              {s.state === "done" && <span className="sr-only"> (done)</span>}
            </span>
          </span>
          {i < steps.length - 1 && <span aria-hidden className={cn("h-0.5 w-4 lg:w-10", i === 0 ? "bg-bg-success" : "bg-bg-muted")} />}
        </li>
      ))}
    </ol>
  );
}

/** A numbered checkout section (Figma: 28 px number, ✓ once done; Heading/H4; a violet text action on the right). */
export function Section({ n, title, done, action, children }: { n: number; title: string; done?: boolean; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(CARD, "flex flex-col gap-4")}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full type-label-s text-text-inverse", done ? "bg-bg-success" : "bg-bg-inverse")}>
          {done ? <Icon name="check" size={16} /> : n}
        </span>
        <h2 id={id} className="min-w-0 flex-1 type-heading-h4 text-text-primary">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The chosen address (Figma's selected address card): label and name, the address and the number, "Default". */
export function AddressCard({ address }: { address: Address }) {
  return (
    <div className="flex items-start gap-3.5 rounded-lg bg-bg-subtle p-4 inset-ring-2 inset-ring-border-focus">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-bg-page">
        <Icon name="map-pin" size={20} className="text-icon-primary" />
      </span>
      <p className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-label-m text-text-primary">
          {addressTitle(address)} · {address.fullName}
        </span>
        <span className="type-body-xs text-text-secondary">
          {addressLine(address)} · {formatPhone(address.phone)}
        </span>
      </p>
      {address.isDefault && <Badge>Default</Badge>}
    </div>
  );
}

export const NEW_ADDRESS = `/account/addresses/new?next=${encodeURIComponent("/checkout")}`;

/**
 * "Change" (decided for F4b): the shared Modal lists the saved addresses to tick one; "Add a new address" opens the
 * address form, which comes back here with the new address chosen.
 */
export function AddressPicker({ open, onOpenChange, addresses, current, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; addresses: Address[]; current: string; onPick: (id: string) => void }) {
  const [picked, setPicked] = useState(current);
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) setPicked(current);
        onOpenChange(next);
      }}
      icon="map-pin"
      title="Deliver to"
      description="Pick one of your saved addresses."
      confirmLabel="Use this address"
      onConfirm={() => {
        onPick(picked);
        onOpenChange(false);
      }}
      cancelLabel="Cancel"
    >
      <RadioCards
        legend="Saved addresses"
        hideLegend
        value={picked}
        onChange={setPicked}
        options={addresses.map((a) => ({
          value: a.id,
          title: `${addressTitle(a)} · ${a.fullName}`,
          description: `${addressLine(a)} · ${formatPhone(a.phone)}`,
          meta: a.isDefault ? "Default" : undefined
        }))}
      />
      <ButtonLink to={NEW_ADDRESS} variant="ghost" size="s" icon="plus" className="self-start">
        Add a new address
      </ButtonLink>
    </Modal>
  );
}

/** Up to four 28 px photos of what's in a package (Figma's thumbs beside the store name). */
function Thumbs({ items }: { items: Package["items"] }) {
  return (
    <span aria-hidden className="flex gap-1.5">
      {items.slice(0, 4).map((i) => (
        <span key={i.variantId} className="size-7 overflow-hidden rounded-sm bg-bg-muted">
          {i.image?.url && <img src={i.image.url} alt="" width={56} height={56} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
        </span>
      ))}
    </span>
  );
}

const itemsText = (items: Package["items"]) => {
  const n = items.reduce((sum, i) => sum + i.quantity, 0);
  return `${n} ${n === 1 ? "item" : "items"}`;
};

/**
 * One store's package: its store, photos and item count, then Standard / Express (Figma: two cards side by side). The
 * radio shows the shopper's pick at once (`chosen`) while the API quotes it, unless the API doesn't offer it.
 */
export function PackageChoice({ pkg, chosen, onChoose }: { pkg: Package; chosen: DeliveryOption | undefined; onChoose: (option: DeliveryOption) => void }) {
  const store = pkg.store.name ?? "";
  const options = pkg.delivery.options ?? [];
  const offered = chosen !== undefined && options.some((o) => o.option === chosen && o.available !== false);
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-bg-subtle p-4">
      <h3 className="flex flex-wrap items-center gap-2">
        <Icon name="store" size={16} className="text-icon-primary" />
        <span className="type-label-m text-text-primary">{store}</span>
        <Thumbs items={pkg.items} />
        <span className="type-body-xs text-text-secondary">{itemsText(pkg.items)}</span>
      </h3>
      <RadioCards<DeliveryOption>
        legend={`Delivery from ${store}`}
        hideLegend
        value={offered ? chosen : (pkg.delivery.option ?? "STANDARD")}
        onChange={onChoose}
        className="lg:grid lg:grid-cols-2"
        options={options.map((o) => {
          const express = o.option === "EXPRESS";
          return {
            value: o.option ?? "STANDARD",
            icon: express ? "zap" : "truck",
            title: express ? "Express" : "Standard",
            description: o.available === false ? "Not offered for these items" : arrivesText(o.days as { min?: number; max?: number }),
            meta: feeText(o.feeCentavos ?? 0),
            disabled: o.available === false
          };
        })}
      />
    </div>
  );
}

/** Phones (Figma "3 Delivery"): one line per store with its choice and price; "Change" opens the choices. */
export function PackageLine({ pkg }: { pkg: Package }) {
  const fee = pkg.delivery.feeCentavos ?? 0;
  return (
    <li className="flex items-center gap-2.5">
      <Icon name="truck" size={16} className="shrink-0 text-icon-secondary" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="type-label-s text-text-primary">{pkg.store.name}</span>
        <span className="type-body-xs text-text-secondary">{deliveryText(pkg.delivery.option ?? "STANDARD", pkg.delivery.days)}</span>
      </span>
      <span className={cn("type-label-s", fee === 0 ? "text-text-success" : "text-text-primary")}>{feeText(fee)}</span>
    </li>
  );
}

/** GCash, Maya, card, cash on delivery: what the API offers, and why not when it doesn't (e.g. over ₱5,000). */
export function PaymentMethods({ offered, value, onChange }: { offered: { method: PaymentMethod; available: boolean; reason: string | null }[]; value: PaymentMethod | null; onChange: (m: PaymentMethod) => void }) {
  const byMethod = new Map(offered.map((m) => [m.method, m]));
  return (
    <RadioCards<PaymentMethod>
      legend="Payment method"
      hideLegend
      value={value}
      onChange={onChange}
      options={METHOD_ORDER.filter((m) => byMethod.has(m)).map((m) => {
        const o = byMethod.get(m);
        return { value: m, title: METHODS[m].title, description: o?.available ? METHODS[m].description : (o?.reason ?? METHODS[m].description), icon: METHODS[m].icon, disabled: !o?.available };
      })}
    />
  );
}

export function SecureNote() {
  return (
    <p className="flex items-center gap-2 type-body-xs text-text-secondary">
      <Icon name="lock" size={14} className="shrink-0 text-icon-secondary" />
      Payments are processed securely by PayMongo. Vendora never stores your card details.
    </p>
  );
}

/** A line of the order summary: 52 px photo with the quantity on its corner, the name, the store and option, the price. */
export function SummaryLine({ item, store }: { item: Package["items"][number]; store: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="relative shrink-0">
        <span className="block size-13 overflow-hidden rounded-md bg-bg-muted">
          {item.image?.url && <img src={item.image.url} alt="" width={104} height={104} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
        </span>
        <span aria-hidden className="absolute -right-2 -top-1.5 flex size-5 items-center justify-center rounded-full bg-bg-inverse type-label-xs text-text-inverse">
          {item.quantity}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate type-label-s text-text-primary">{item.title}</span>
        {/* Not inside the cut-off name: there it would sit past the end of the long name, off the screen's edge. */}
        <span className="sr-only">Quantity {item.quantity}</span>
        <span className="truncate type-body-xs text-text-secondary">
          {store} · {item.variantName}
        </span>
      </span>
      <span className="type-label-m text-text-primary">{peso(item.lineTotalCentavos)}</span>
    </li>
  );
}

/** Subtotal, delivery and VAT (Figma's rows, the same in the summary card and the payment card of the confirmation). */
export function Sums({ itemCount, packageCount, subtotal, delivery, withItemCount = true }: { itemCount: number; packageCount: number; subtotal: number; delivery: number; withItemCount?: boolean }) {
  const row = "flex items-center justify-between gap-4";
  return (
    <dl className="flex flex-col gap-3">
      <div className={row}>
        <dt className="type-body-s text-text-secondary">{withItemCount ? `Subtotal (${itemCount} ${itemCount === 1 ? "item" : "items"})` : "Subtotal"}</dt>
        <dd className="type-label-m text-text-primary">{peso(subtotal)}</dd>
      </div>
      <div className={row}>
        <dt className="type-body-s text-text-secondary">
          Delivery ({packageCount} {packageCount === 1 ? "package" : "packages"})
        </dt>
        <dd className="type-label-m text-text-primary">{feeText(delivery)}</dd>
      </div>
      <div className={row}>
        <dt className="type-body-s text-text-secondary">VAT (12%)</dt>
        <dd className="type-label-m text-text-secondary">Included</dd>
      </div>
    </dl>
  );
}

/** Figma (checkout): a white card under the summary. */
export function BuyerProtection() {
  return (
    <div className="flex gap-3 rounded-lg bg-bg-page p-4 inset-ring inset-ring-border-default">
      <Icon name="shield-check" size={20} className="mt-0.5 shrink-0 text-icon-success" />
      <p className="flex flex-col gap-0.5">
        <span className="type-label-s text-text-primary">Vendora buyer protection</span>
        <span className="type-body-xs text-text-secondary">Get the items you ordered or your money back — from every seller.</span>
      </p>
    </div>
  );
}

export function Terms() {
  return (
    <p className="text-center type-body-xs text-text-secondary">
      By placing your order you agree to Vendora's{" "}
      <Link to="/info/terms" className="underline hover:text-text-primary">
        Terms of Service
      </Link>{" "}
      and{" "}
      <Link to="/info/privacy" className="underline hover:text-text-primary">
        Privacy Policy
      </Link>
      .
    </p>
  );
}

/** A violet text button in a section's head ("Change", "Sign out"), Figma's Label/S link. */
export function TextAction({ children, ...rest }: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cn(linkClass, "rounded-sm disabled:opacity-50")} {...rest}>
      {children}
    </button>
  );
}
