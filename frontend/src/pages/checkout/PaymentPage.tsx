import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ApiError } from "@/api/client";
import { formatCountdown } from "@/auth/authUtils";
import { useMe } from "@/auth/session";
import { cartKey } from "@/cart/useCart";
import { Icon, type IconName } from "@/components/icons/Icon";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { Modal } from "@/components/ui/Modal";
import { RadioCards } from "@/components/ui/RadioCards";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";
import { formatArrival, formatDateTime } from "@/lib/time";
import { useCountdown } from "@/lib/useCountdown";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { formatPhone } from "@/pages/account/addresses/addressUtils";
import {
  COD_LIMIT_CENTAVOS,
  goPay,
  METHOD_ORDER,
  METHODS,
  orderKey,
  paymentPath,
  useCancelOrder,
  useOrder,
  useReloadWhenRestored,
  useRetryPayment,
  type Order,
  type OrderPackage,
  type PaymentMethod
} from "./checkoutApi";
import { CARD, CARD_BASE, Sums, TextAction } from "./CheckoutParts";
import { addressLine, firstName, onTheWay, paymentView, type PaymentView } from "./checkoutState";

const TITLES: Record<PaymentView, string> = {
  waiting: "Waiting for payment",
  failed: "Payment didn't go through",
  choose: "Choose how to pay",
  confirmed: "Order confirmed",
  cancelled: "Order cancelled"
};

/**
 * /checkout/payment?order=… : where PayMongo sends the shopper back (`&cancelled=1` when they backed out), and where
 * "Place order" lands. One order, asked every 3 seconds while unpaid (the API then asks PayMongo), shown as Figma's
 * "Payment Waiting", "Payment Failed" or "Order Confirmation", or as cancelled once its 15 minutes ran out.
 */
export default function PaymentPage() {
  const [params] = useSearchParams();
  const id = params.get("order");
  const desktop = useMediaQuery(DESKTOP);
  const [choosing, setChoosing] = useState(false);
  const order = useOrder(id, { poll: true });
  const client = useQueryClient();
  useReloadWhenRestored();

  const data = order.data;
  const view = data ? paymentView(data, { cameBackCancelled: params.get("cancelled") === "1", choosing }) : null;
  // Paid: the order's items have left the cart (the header's count too).
  useEffect(() => {
    if (view === "confirmed") void client.invalidateQueries({ queryKey: cartKey });
  }, [view, client]);
  const heading = useFocusOnChange(view);

  if (!id || (order.error instanceof ApiError && order.error.status >= 400 && order.error.status < 500)) return <NotFound />;
  if (!data || !view)
    return (
      <div className={cn(CONTAINER, "py-10")}>
        <title>Payment · Vendora</title>
        {order.isError ? (
          <Alert
            tone="danger"
            title="We couldn't load your order"
            action={
              <Button variant="outline" size="s" onClick={() => void order.refetch()}>
                Try again
              </Button>
            }
          >
            {order.error.message}
          </Alert>
        ) : (
          <div aria-busy="true" className="mx-auto flex max-w-md flex-col items-center gap-5">
            <p role="status" className="sr-only">
              Loading your order…
            </p>
            <Skeleton className="size-18 rounded-full" />
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
        )}
      </div>
    );

  return (
    <div className={cn(CONTAINER, "flex flex-col pb-8 pt-4 lg:pb-20 lg:pt-10")}>
      <title>{`${TITLES[view]} · Vendora`}</title>
      {view === "confirmed" ? (
        <Confirmed order={data} desktop={desktop} heading={heading} />
      ) : view === "cancelled" ? (
        <Cancelled order={data} heading={heading} />
      ) : view === "waiting" ? (
        <Waiting order={data} heading={heading} onChooseAnother={() => setChoosing(true)} />
      ) : (
        <PayAgain order={data} failed={view === "failed"} desktop={desktop} heading={heading} />
      )}
    </div>
  );
}

/**
 * When the page turns to another view by itself (paid, or the time ran out), its new heading takes focus, so a screen
 * reader says what happened. Not on arrival: the page starts at its top anyway.
 */
function useFocusOnChange(view: PaymentView | null) {
  const ref = useRef<HTMLHeadingElement>(null);
  const shown = useRef<PaymentView | null>(null);
  useEffect(() => {
    if (!view) return;
    if (shown.current && shown.current !== view) ref.current?.focus();
    shown.current = view;
  }, [view]);
  return ref;
}
type HeadingRef = ReturnType<typeof useFocusOnChange>;

/** How each method is named in "Waiting for GCash…" (a card is paid on PayMongo's page, not in an app). */
const WAIT: Record<PaymentMethod, { title: string; body: string; again: string }> = {
  GCASH: { title: "Waiting for GCash…", body: "Approve the payment in the GCash page or app. You'll come back here automatically.", again: "Open GCash again" },
  MAYA: { title: "Waiting for Maya…", body: "Approve the payment in the Maya page or app. You'll come back here automatically.", again: "Open Maya again" },
  CARD: { title: "Waiting for your card payment…", body: "Finish paying on the card page (your bank may ask you to confirm it). You'll come back here automatically.", again: "Open the card page again" },
  COD: { title: "Placing your order…", body: "This takes a moment.", again: "" }
};

const packagesText = (n: number) => `${n} ${n === 1 ? "package" : "packages"}`;

/** Figma "Payment Waiting — Mobile" (desktops too: the payment page opens in this tab, decided for F4b). */
function Waiting({ order, heading, onChooseAnother }: { order: Order; heading: HeadingRef; onChooseAnother: () => void }) {
  const words = WAIT[order.payment.method];
  const until = order.payment.expiresAt ? Date.parse(order.payment.expiresAt) : null;
  const left = useCountdown(until);
  const url = order.payment.checkoutUrl;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 py-6 text-center lg:py-10">
      <span className="flex size-18 items-center justify-center rounded-full bg-bg-ai-subtle">
        <Icon name="loader" size={34} className="text-icon-ai" />
      </span>
      <h1 ref={heading} tabIndex={-1} className="type-heading-h2 text-text-primary outline-none">
        {words.title}
      </h1>
      <p className="type-body-m text-text-secondary">{words.body}</p>
      <div className="flex w-full flex-col items-center gap-1.5 rounded-xl bg-bg-page p-5 inset-ring inset-ring-border-default">
        <span className="type-body-xs text-text-secondary">Amount to pay</span>
        <span className="type-price-xl text-text-primary">{peso(order.totals.totalCentavos ?? 0)}</span>
        <span className="type-body-xs text-text-secondary">
          Order #{order.number} · {packagesText(order.packages.length)}
        </span>
      </div>
      {until !== null && (
        <p className="flex items-center gap-1.5 type-label-s text-text-secondary">
          <Icon name="clock" size={16} className="text-icon-secondary" />
          {left > 0 ? `Payment link expires in ${formatCountdown(left)}` : "The payment link has expired"}
        </p>
      )}
      <div className="flex w-full flex-col gap-3 pt-4">
        {url && left > 0 && (
          <a href={url} className={buttonClass({ variant: "outline", size: "l", fullWidth: true })}>
            <Icon name="external-link" size={20} />
            {words.again}
          </a>
        )}
        <Button variant="ghost" size="l" fullWidth onClick={onChooseAnother}>
          Cancel and choose another method
        </Button>
      </div>
    </div>
  );
}

/**
 * Figma "Payment Failed — Mobile": what happened, the methods again (cash on delivery only up to ₱5,000), "Try again".
 * Also "Cancel and choose another method" from the waiting page (then without the red alert). The previous PayMongo
 * page is stopped by the API before a new one starts, so it can't also be paid.
 */
function PayAgain({ order, failed, desktop, heading }: { order: Order; failed: boolean; desktop: boolean; heading: HeadingRef }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const retry = useRetryPayment(order.id);
  const cancel = useCancelOrder(order.id);
  const [method, setMethod] = useState<PaymentMethod>(order.payment.method);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const total = order.totals.totalCentavos ?? 0;
  const tried = order.payment.method === "CARD" ? "card" : METHODS[order.payment.method].title;

  const onTry = () => {
    setError(null);
    retry.mutate(method, {
      onSuccess: ({ order: now, nextAction }) => {
        if (nextAction?.url) {
          setLeaving(true);
          goPay(nextAction.url, paymentPath(now.id));
        } else void navigate(paymentPath(now.id), { replace: true }); // cash on delivery (or paid after all): the confirmation
      },
      onError: (err) => {
        setError(err.message);
        // Closed meanwhile (its 15 minutes ran out) or still being paid: show what the order is now.
        if (err instanceof ApiError && err.status === 409) void client.invalidateQueries({ queryKey: orderKey(order.id) });
      }
    });
  };
  const onCancel = () =>
    cancel.mutate(undefined, {
      onSuccess: (now) => {
        setConfirmCancel(false);
        if (now.status === "CANCELLED") void navigate("/cart");
      },
      onError: (err) => {
        setConfirmCancel(false);
        setError(err.message);
      }
    });

  const busy = retry.isPending || leaving;
  const tryLabel = method === "COD" ? "Place order" : "Try again";
  const bar = (
    <>
      {error && (
        <p role="alert" className="flex gap-1.5 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <p className="flex shrink-0 flex-col">
          <span className="type-body-xs text-text-secondary">Total</span>
          <span className="type-price-l text-text-primary">{peso(total)}</span>
        </p>
        <Button size="l" icon="lock" className="min-w-0 flex-1" busy={busy} onClick={onTry}>
          {tryLabel}
        </Button>
      </div>
    </>
  );
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3 lg:gap-4">
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        {failed ? "Payment didn't go through" : "Choose how to pay"}
      </h1>
      {failed ? (
        <Alert tone="danger" title="Payment didn't go through">
          Your {tried} payment was cancelled or declined. You haven't been charged — try again or choose another method.
        </Alert>
      ) : (
        <Alert tone="info" title="Choose how to pay">
          Nothing has been charged. Pick a method, then continue.
        </Alert>
      )}
      <section aria-labelledby="pay-again-title" className={cn(CARD, "flex flex-col gap-3")}>
        <h2 id="pay-again-title" className="type-heading-h4 text-text-primary">
          Payment method
        </h2>
        <RadioCards<PaymentMethod>
          legend="Payment method"
          hideLegend
          value={method}
          onChange={(m) => {
            setError(null);
            setMethod(m);
          }}
          options={METHOD_ORDER.map((m) => {
            const codBlocked = m === "COD" && total > COD_LIMIT_CENTAVOS;
            return { value: m, title: METHODS[m].title, description: codBlocked ? "Not available for orders over ₱5,000" : METHODS[m].description, icon: METHODS[m].icon, disabled: codBlocked };
          })}
        />
        {desktop && <div className="flex flex-col gap-2 border-t border-border-default pt-4">{bar}</div>}
      </section>
      <p className="flex items-center gap-2 type-body-xs text-text-secondary">
        <Icon name="check" size={14} className="shrink-0 text-icon-success" />
        Your cart and address are saved — nothing to re-enter.
      </p>
      <p className="type-body-xs text-text-secondary">
        Changed your mind?{" "}
        <TextAction aria-haspopup="dialog" onClick={() => setConfirmCancel(true)}>
          Cancel this order
        </TextAction>
      </p>
      {!desktop && (
        <>
          {/* Figma: the bar sits at the bottom of the screen; the space keeps the last lines above it. */}
          <div aria-hidden className="h-32" />
          <div className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2 border-t border-border-default bg-bg-page px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-lg md:px-6">{bar}</div>
        </>
      )}
      <Modal
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        tone="danger"
        title="Cancel this order?"
        description="Nothing has been charged. Your items stay in your cart, so you can check out again whenever you like."
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        onConfirm={onCancel}
        busy={cancel.isPending}
      />
    </div>
  );
}

const STATUS: Record<NonNullable<OrderPackage["status"]>, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  PREPARING: "Preparing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Returned"
};

const METHOD_ICON: Record<PaymentMethod, IconName> = { GCASH: "wallet", MAYA: "wallet", CARD: "credit-card", COD: "banknote" };

type OrderAddress = { fullName: string; phone: string; street: string; barangay: string; city: string; province: string | null; postalCode: string };

/** Figma "Order Confirmation": the receipt, the packages on their way, payment and address; Track my order. */
function Confirmed({ order, desktop, heading }: { order: Order; desktop: boolean; heading: HeadingRef }) {
  const me = useMe().data;
  const cod = order.payment.method === "COD";
  const address = order.address as unknown as OrderAddress;
  const total = order.totals.totalCentavos ?? 0;
  const actions = (
    <div className="flex flex-col gap-3 lg:flex-row">
      <ButtonLink to={`/orders/${order.id}`} size="l" icon="package" fullWidth={!desktop}>
        Track my order
      </ButtonLink>
      <ButtonLink to="/" variant="outline" size="l" fullWidth={!desktop}>
        Continue shopping
      </ButtonLink>
    </div>
  );
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
        <section className={cn(CARD_BASE, "flex flex-col items-center gap-3 p-5 text-center lg:items-start lg:p-8 lg:text-left")}>
          <span className="flex size-14 items-center justify-center rounded-full bg-bg-success-subtle lg:size-16">
            <Icon name="circle-check" size={desktop ? 34 : 30} className="text-icon-success" />
          </span>
          <h1 ref={heading} tabIndex={-1} className="type-heading-h1 text-text-primary outline-none lg:type-display-m">
            Order confirmed!
          </h1>
          {me && (
            <p className="type-body-m text-text-secondary">
              Thanks, {firstName(me.name)}. {cod ? "Your order details are on their way" : "Your receipt is on its way"} to {me.email}.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-md bg-bg-subtle px-3 py-2">
            <span className="type-label-m text-text-primary">Order #{order.number}</span>
            <CopyNumber number={order.number} />
            {cod ? <Badge>Cash on delivery</Badge> : <Badge variant="success">Paid with {METHODS[order.payment.method].short}</Badge>}
          </div>
        </section>

        <section aria-labelledby="shipments-title" className="flex flex-col gap-3">
          <h2 id="shipments-title" className="type-heading-h4 text-text-primary lg:type-heading-h3">
            {onTheWay(order.packages.length)}
          </h2>
          {order.packages.map((p) => (
            <Shipment key={p.id} pkg={p} />
          ))}
        </section>
        {desktop && actions}
      </div>

      <div className="flex flex-col gap-4">
        <section aria-labelledby="paid-title" className={cn(CARD, "flex flex-col gap-3")}>
          <h2 id="paid-title" className="type-heading-h4 text-text-primary">
            Payment
          </h2>
          <Sums itemCount={order.itemCount} packageCount={order.packages.length} subtotal={order.totals.subtotalCentavos ?? 0} delivery={order.totals.deliveryCentavos ?? 0} />
          <hr className="border-border-default" />
          <p className="flex items-center justify-between gap-4">
            <span className="type-label-m text-text-primary">{cod ? "To pay on delivery" : "Total paid"}</span>
            <span className="type-price-l text-text-primary">{peso(total)}</span>
          </p>
          <p className="flex items-center gap-2 type-body-xs text-text-secondary">
            <Icon name={METHOD_ICON[order.payment.method]} size={16} className="shrink-0 text-icon-secondary" />
            {cod ? "Cash on delivery · pay the rider when your packages arrive" : `${METHODS[order.payment.method].title}${order.payment.paidAt ? ` · ${formatDateTime(order.payment.paidAt)}` : ""}`}
          </p>
        </section>
        <section aria-labelledby="to-title" className={cn(CARD, "flex flex-col gap-2")}>
          <h2 id="to-title" className="type-heading-h4 text-text-primary">
            Delivering to
          </h2>
          <p className="flex gap-2.5 type-body-s text-text-primary">
            <Icon name="map-pin" size={18} className="mt-0.5 shrink-0 text-icon-secondary" />
            <span className="flex min-w-0 flex-col">
              <span>
                {address.fullName} · {formatPhone(address.phone)}
              </span>
              <span>{addressLine(address)}</span>
            </span>
          </p>
        </section>
      </div>
      {!desktop && actions}
    </div>
  );
}

/** One store's package: its items and when it should arrive (counted from the payment, the API's estimate). */
function Shipment({ pkg }: { pkg: OrderPackage }) {
  const estimate = pkg.estimatedDelivery;
  return (
    <article aria-label={`From ${pkg.store?.name ?? "the seller"}`} className={cn(CARD_BASE, "flex flex-col gap-3 p-4")}>
      <div className="flex items-center gap-2">
        <Icon name="store" size={16} className="shrink-0 text-icon-primary" />
        <h3 className="min-w-0 flex-1 type-label-m text-text-primary">{pkg.store?.name}</h3>
        {pkg.status && <Badge>{STATUS[pkg.status]}</Badge>}
      </div>
      <ul className="flex flex-col gap-3">
        {(pkg.items ?? []).map((i) => (
          <li key={i.id} className="flex items-center gap-3">
            <span className="size-12 shrink-0 overflow-hidden rounded-md bg-bg-muted">
              {i.imageUrl && <img src={i.imageUrl} alt="" width={96} height={96} loading="lazy" decoding="async" className={SQUARE_PHOTO} />}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="type-body-s text-text-primary">
                {i.title}
                {(i.quantity ?? 1) > 1 && ` × ${i.quantity}`}
              </span>
              <span className="type-body-xs text-text-secondary">{i.variantName}</span>
            </span>
          </li>
        ))}
      </ul>
      {estimate?.earliest && estimate.latest && (
        <p className="flex items-center gap-1.5 type-label-s text-text-success">
          <Icon name="truck" size={16} className="shrink-0 text-icon-success" />
          {formatArrival(estimate.earliest, estimate.latest)} · {pkg.deliveryOption === "EXPRESS" ? "Express" : "Standard"} delivery
        </p>
      )}
    </article>
  );
}

/** Figma's copy icon beside the order number. */
function CopyNumber({ number }: { number: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <>
      <button
        type="button"
        aria-label="Copy order number"
        title="Copy order number"
        onClick={() => void navigator.clipboard?.writeText(number).then(() => setCopied(true), () => undefined)}
        className="-m-1 flex size-7 items-center justify-center rounded-full text-icon-secondary hover:bg-bg-muted"
      >
        <Icon name={copied ? "check" : "copy"} size={14} />
      </button>
      <span role="status" className="sr-only">
        {copied ? "Order number copied" : ""}
      </span>
    </>
  );
}

/** The 15 minutes ran out, or the order was cancelled. */
function Cancelled({ order, heading }: { order: Order; heading: HeadingRef }) {
  const paid = order.payment.paidAt !== null;
  return (
    <Centered icon="circle-x">
      <h1 ref={heading} tabIndex={-1} className="type-heading-h2 text-text-primary outline-none">
        This order was cancelled
      </h1>
      <p className="type-body-m text-text-secondary">
        {paid
          ? `Order #${order.number} was cancelled. Your payment is refunded to where it came from.`
          : `Order #${order.number} wasn't paid in time, or it was cancelled. Nothing was charged, and your items are still in your cart.`}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink to="/cart" size="l">
          Back to cart
        </ButtonLink>
        <ButtonLink to="/orders" variant="outline" size="l">
          Your orders
        </ButtonLink>
      </div>
    </Centered>
  );
}

function NotFound() {
  return (
    <div className={cn(CONTAINER, "py-10")}>
      <title>Order not found · Vendora</title>
      <Centered icon="package">
        <h1 className="type-heading-h2 text-text-primary">We couldn't find this order</h1>
        <p className="type-body-m text-text-secondary">The link may be incomplete, or the order belongs to another account.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink to="/orders" size="l">
            Your orders
          </ButtonLink>
          <ButtonLink to="/cart" variant="outline" size="l">
            Back to cart
          </ButtonLink>
        </div>
      </Centered>
    </div>
  );
}

function Centered({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-6 text-center lg:py-10">
      <span className="flex size-18 items-center justify-center rounded-full bg-bg-page">
        <Icon name={icon} size={34} className="text-icon-secondary" />
      </span>
      {children}
    </div>
  );
}
