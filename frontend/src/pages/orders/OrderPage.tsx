import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { CONTAINER } from "@/components/layout/links";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { formatPhone } from "@/pages/account/addresses/addressUtils";
import { METHODS, paymentPath, type Order, type OrderPackage } from "@/pages/checkout/checkoutApi";
import { CARD, Sums } from "@/pages/checkout/CheckoutParts";
import { addressLine } from "@/pages/checkout/checkoutState";
import { NotFoundView } from "@/pages/NotFoundPage";
import { Rating } from "@/components/ui/Rating";
import { BuyAgainButton, Thumb } from "./OrderParts";
import { useCancelPaidOrder, useConfirmReceived, useOrderByRef } from "./ordersApi";
import { EditReviewModal, WriteReviewButton, WriteReviewModal } from "./ReviewModals";
import { editButtonId, itemsToReview, writeButtonId, type MyReview, type OrderItem } from "./reviewsState";
import { canBuyAgain, cancelText, eventWhen, orderBadge, packageItemsTitle, receivedNote, refundView, statusHead, stepsView, type StatusHead } from "./ordersState";

type OrderAddress = { fullName: string; phone: string; street: string; barangay: string; city: string; province: string | null; postalCode: string };
const count = new Intl.NumberFormat("en-PH");

/**
 * /orders/:ref (Figma "Order Tracking — Desktop / Mobile", 5c and 6c): one order by its id or number (VD-21458). Each
 * store's package has its own status card (arrival, progress, Order received, timeline) and items (decided for F4c);
 * the sellers, the address and the payment are in the side column. Within an hour of paying: Cancel order.
 */
export default function OrderPage() {
  const { ref = "" } = useParams();
  const { order, missing, lookupError } = useOrderByRef(ref);
  if (missing) return <NotFoundView docTitle="Order not found" heading="We couldn't find this order" message="The link may be incomplete, or the order belongs to another account." />;
  const failed = order.isError ? order : lookupError;
  return (
    <div className="bg-bg-subtle">
      <div className={cn(CONTAINER, "flex flex-col gap-4 pb-12 pt-4 lg:gap-6 lg:pb-20 lg:pt-6")}>
        {order.data ? (
          <OrderView key={order.data.id} order={order.data} />
        ) : failed ? (
          <>
            <title>Order · Vendora</title>
            <Alert
              tone="danger"
              title="We couldn't load this order"
              action={
                <Button variant="outline" size="s" onClick={() => void failed.refetch()}>
                  Try again
                </Button>
              }
            >
              {failed.error?.message}
            </Alert>
          </>
        ) : (
          <Loading />
        )}
      </div>
    </div>
  );
}

function OrderView({ order }: { order: Order }) {
  const desktop = useMediaQuery(DESKTOP);
  const badge = orderBadge(order);
  const received = useConfirmReceived(order.id);
  const cancel = useCancelPaidOrder(order.id);
  const [receiving, setReceiving] = useState<OrderPackage | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [failure, setFailure] = useState("");
  const [said, setSaid] = useState("");
  const [writing, setWriting] = useState<{ key: number; pkg: OrderPackage; items: OrderItem[] } | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [editing, setEditing] = useState<{ key: number; pkgId: string; item: OrderItem; review: MyReview } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const buyAgain = canBuyAgain(order);
  const address = order.address as unknown as OrderAddress;

  // After a change the button that opened the Modal may be gone (the package is delivered, the order cancelled, the
  // last item reviewed): once the Modal has closed, focus goes to the first of these that's still on the page. `when`
  // waits for the order on screen to show the change: the cache is updated at once, but the page hears of it a moment
  // later, and until then the old button is still there.
  const focusNext = useRef<{ ids: string[]; when?: (o: Order) => boolean } | null>(null);
  // A new key each time a review Modal opens, so it starts from the saved state.
  const opened = useRef(0);
  useEffect(() => {
    const plan = focusNext.current;
    if (!plan || receiving || cancelling || writeOpen || editOpen) return;
    if (plan.when && !plan.when(order)) return;
    focusNext.current = null;
    plan.ids.map((id) => document.getElementById(id)).find(Boolean)?.focus();
  }, [receiving, cancelling, writeOpen, editOpen, order]);

  const startWriting = (pkg: OrderPackage) => {
    setWriting({ key: ++opened.current, pkg, items: itemsToReview(pkg) });
    setWriteOpen(true);
  };
  const closeWriting = (open: boolean) => {
    if (open || !writing) return;
    focusNext.current = { ids: [writeButtonId(writing.pkg.id ?? ""), `items-${writing.pkg.id}`] };
    setWriteOpen(false);
  };
  const startEditing = (pkg: OrderPackage, item: OrderItem) => {
    if (!item.review) return;
    setEditing({ key: ++opened.current, pkgId: pkg.id ?? "", item, review: item.review });
    setEditOpen(true);
  };
  // Closed (Cancel, ✕, Keep review, or nothing changed): back to its Edit review; if the review went meanwhile (deleted
  // in another tab), to the package's Write a review or its items heading.
  const closeEditing = (open: boolean) => {
    if (open || !editing) return;
    focusNext.current = { ids: [editButtonId(editing.item.id ?? ""), writeButtonId(editing.pkgId), `items-${editing.pkgId}`] };
    setEditOpen(false);
  };
  const editDone = (what: "saved" | "deleted") => {
    if (!editing) return;
    if (what === "saved") closeEditing(false);
    else {
      // Deleted: once the page shows the item without its review, the package's Write a review is back.
      const id = editing.item.id;
      const gone = (o: Order) => !o.packages.some((p) => p.items?.some((i) => i.id === id && i.review));
      focusNext.current = { ids: [writeButtonId(editing.pkgId), `items-${editing.pkgId}`], when: gone };
      setEditOpen(false);
    }
    setSaid(what === "saved" ? "Your review is saved." : "Your review was deleted. You can write a new one any time.");
  };

  const confirmReceived = () => {
    const pkg = receiving;
    if (!pkg?.id) return;
    received.mutate(pkg.id, {
      onSuccess: () => {
        focusNext.current = { ids: [`status-${pkg.id}`] };
        setReceiving(null);
        setSaid(`Thanks. Your package from ${pkg.store?.name ?? "the seller"} is marked as delivered.`);
      },
      onError: (err) => {
        setReceiving(null);
        setFailure(err.message);
      }
    });
  };
  const confirmCancel = () =>
    cancel.mutate(undefined, {
      onSuccess: () => {
        focusNext.current = { ids: ["order-title"] };
        setCancelling(false);
        setSaid("Your order was cancelled.");
      },
      onError: (err) => {
        setCancelling(false);
        setFailure(err.message);
      }
    });

  const actions = (order.canCancel || buyAgain) && (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      {buyAgain && <BuyAgainButton order={order} size="m" fullWidth={!desktop} />}
      {order.canCancel && (
        <Button variant="outline" size="m" fullWidth={!desktop} onClick={() => setCancelling(true)}>
          Cancel order
        </Button>
      )}
    </div>
  );

  return (
    <>
      <title>{`Order #${order.number} · Vendora`}</title>
      <Breadcrumbs items={[{ label: "Account", to: "/account" }, { label: "Orders", to: "/orders" }, { label: `#${order.number}` }]} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          to="/orders"
          aria-label="Back to Your orders"
          className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted lg:hidden"
        >
          <Icon name="chevron-left" size={20} />
        </Link>
        <h1 id="order-title" tabIndex={-1} className="type-heading-h4 text-text-primary outline-none lg:type-heading-h1">
          Order #{order.number}
        </h1>
        <Badge variant={badge.variant}>{badge.label}</Badge>
        {desktop && actions && <div className="ml-auto">{actions}</div>}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>

      {order.status === "PENDING_PAYMENT" && (
        <Alert
          tone="warning"
          title="Waiting for payment"
          action={
            <ButtonLink to={paymentPath(order.id)} size="s">
              Pay now
            </ButtonLink>
          }
        >
          Pay within 15 minutes of ordering, or the order is cancelled and nothing is charged.
        </Alert>
      )}

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-3 lg:gap-5">
          {order.packages.map((p) => (
            <Package
              key={p.id}
              order={order}
              pkg={p}
              desktop={desktop}
              onReceived={() => setReceiving(p)}
              onWrite={() => startWriting(p)}
              onEdit={(item) => startEditing(p, item)}
            />
          ))}
        </div>
        <div className="flex flex-col gap-3 lg:gap-4">
          {order.packages.map((p) => (
            <Seller key={p.id} pkg={p} />
          ))}
          <section aria-labelledby="to-title" className={cn(CARD, "flex flex-col gap-2")}>
            <h2 id="to-title" className="type-heading-h5 text-text-primary">
              Delivering to
            </h2>
            <p className="flex flex-col type-body-s text-text-secondary">
              <span>
                {address.fullName} · {formatPhone(address.phone)}
              </span>
              <span>{addressLine(address)}</span>
            </p>
          </section>
          <Payment order={order} />
        </div>
      </div>
      {!desktop && actions}

      <Modal
        open={receiving !== null}
        onOpenChange={(open) => !open && setReceiving(null)}
        icon="package"
        title={`Got your package from ${receiving?.store?.name ?? "the seller"}?`}
        description="Only confirm once it's in your hands: this can't be undone, and the seller gets paid."
        confirmLabel="Yes, I got it"
        cancelLabel="Not yet"
        onConfirm={confirmReceived}
        busy={received.isPending}
      />
      <Modal
        open={cancelling}
        onOpenChange={setCancelling}
        tone="danger"
        title="Cancel this order?"
        description={cancelText(order)}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        onConfirm={confirmCancel}
        busy={cancel.isPending}
      />
      <Modal open={failure !== ""} onOpenChange={() => setFailure("")} tone="danger" title="That didn't work" description={failure} />
      {writing && <WriteReviewModal key={writing.key} open={writeOpen} onOpenChange={closeWriting} order={order} pkg={writing.pkg} items={writing.items} />}
      {editing && (
        <EditReviewModal key={editing.key} open={editOpen} onOpenChange={closeEditing} orderId={order.id} item={editing.item} review={editing.review} onDone={editDone} />
      )}
    </>
  );
}

const HEAD_TONE: Record<StatusHead["tone"], { wrap: string; icon: string }> = {
  success: { wrap: "bg-bg-success-subtle", icon: "text-icon-success" },
  warning: { wrap: "bg-bg-warning-subtle", icon: "text-icon-warning" },
  neutral: { wrap: "bg-bg-muted", icon: "text-icon-primary" },
  muted: { wrap: "bg-bg-muted", icon: "text-icon-secondary" }
};

/** One store's package: its status card (Figma "Status") and what's in it ("2 items in this package"). */
function Package({
  order,
  pkg,
  desktop,
  onReceived,
  onWrite,
  onEdit
}: {
  order: Order;
  pkg: OrderPackage;
  desktop: boolean;
  onReceived: () => void;
  onWrite: () => void;
  onEdit: (item: OrderItem) => void;
}) {
  const head = statusHead(pkg);
  const store = pkg.store?.name ?? "the seller";
  const cancelled = pkg.status === "CANCELLED";
  const refund = refundView(pkg, order.payment.method);
  const events = pkg.events ?? [];
  return (
    <section aria-label={`Package from ${store}`} className="flex flex-col gap-3 lg:gap-5">
      <div className={cn(CARD, "flex flex-col gap-4")}>
        <div className="flex items-center gap-3">
          <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", HEAD_TONE[head.tone].wrap)}>
            <Icon name={head.icon} size={22} className={HEAD_TONE[head.tone].icon} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id={`status-${pkg.id}`} tabIndex={-1} className="type-heading-h4 text-text-primary outline-none lg:type-heading-h3">
              {head.title}
            </h2>
            <p className="type-body-xs text-text-secondary">{head.detail}</p>
          </div>
        </div>
        {!cancelled && desktop && <Steps pkg={pkg} />}
        {pkg.canConfirmReceived && (
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
            <Button size="m" icon="circle-check" fullWidth={!desktop} onClick={onReceived} className="shrink-0">
              Order received
            </Button>
            <p className="type-body-xs text-text-secondary">{receivedNote(pkg.autoConfirmAt)}</p>
          </div>
        )}
        {cancelled ? (
          refund && (
            <>
              <hr className="border-border-default" />
              <p className="flex items-center justify-between gap-4">
                <span className="type-body-s text-text-secondary">{refund.label}</span>
                <span className="type-price-m text-text-primary">{refund.amount}</span>
              </p>
              <div className="flex items-center gap-2">
                <Badge variant={refund.badge.variant}>{refund.badge.label}</Badge>
                <p className="type-body-xs text-text-secondary">{refund.note}</p>
              </div>
            </>
          )
        ) : (
          events.length > 0 && (
            <>
              <hr className="border-border-default" />
              <ol aria-label="Tracking history" className="flex flex-col gap-3.5">
                {events.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="flex gap-3">
                    <span aria-hidden className="pt-1">
                      <span className={cn("block size-2.5 rounded-full", i === 0 ? "bg-bg-inverse" : "bg-bg-muted")} />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="type-label-s text-text-primary">{e.message}</span>
                      <time dateTime={e.at} className="type-body-xs text-text-secondary">
                        {eventWhen(e)}
                      </time>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )
        )}
      </div>

      <div className={cn(CARD, "flex flex-col gap-3")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`items-${pkg.id}`} tabIndex={-1} className="type-heading-h4 text-text-primary outline-none">
            {packageItemsTitle(pkg)}
          </h3>
          {itemsToReview(pkg).length > 0 && (
            <>
              <span id={`from-${pkg.id}`} hidden>
                Package from {store}
              </span>
              <WriteReviewButton id={writeButtonId(pkg.id ?? "")} busy={false} onClick={onWrite} describedBy={`from-${pkg.id}`} />
            </>
          )}
        </div>
        <ul className="flex flex-col gap-3">
          {(pkg.items ?? []).map((i) => (
            <li key={i.id} className="flex items-center gap-3">
              <Thumb url={i.imageUrl} className="size-13 lg:size-14" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link id={`item-${i.id}`} to={`/products/${i.productId}`} className="type-label-s text-text-primary hover:underline">
                  {i.title}
                </Link>
                <span className="type-body-xs text-text-secondary">
                  {i.variantName}
                  {(i.quantity ?? 1) > 1 && ` · ${i.quantity} × ${peso(i.unitPriceCentavos ?? 0)}`}
                </span>
                {i.review && (
                  // Your review of it: its stars, "Hidden" if moderation took it off the product page, and Edit review.
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                    <Rating value={i.review.rating} stars />
                    <span className="type-body-xs text-text-secondary">Your review</span>
                    {i.review.status === "HIDDEN" && <Badge variant="neutral">Hidden</Badge>}
                    <button
                      id={editButtonId(i.id ?? "")}
                      type="button"
                      aria-describedby={`item-${i.id}`}
                      onClick={() => onEdit(i)}
                      className="min-h-6 rounded-sm type-label-xs text-text-primary underline underline-offset-2 hover:text-text-secondary"
                    >
                      Edit review
                    </button>
                  </span>
                )}
              </span>
              <span className="shrink-0 type-label-m text-text-primary">{peso(i.lineTotalCentavos ?? 0)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Figma's progress (desktop): Ordered, Preparing, Shipped, Delivered with the day each was reached. */
function Steps({ pkg }: { pkg: OrderPackage }) {
  const steps = stepsView(pkg);
  const current = steps.findLastIndex((s) => s.done);
  return (
    <ol aria-label="Delivery progress" className="grid grid-cols-4">
      {steps.map((s, i) => (
        <li key={s.label} aria-current={i === current ? "step" : undefined} className="relative flex flex-col items-center gap-2 text-center">
          {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-[5.5px] h-0.75 w-full", s.done ? "bg-bg-success" : "bg-bg-muted")} />}
          {/* z-1: above the next step's line, which starts at this dot's middle. */}
          <span aria-hidden className={cn("relative z-1 size-3.5 rounded-full", s.done ? "bg-bg-success" : "bg-bg-muted")} />
          <span className="flex flex-col gap-0.5">
            <span className={s.done ? "type-label-xs text-text-primary" : "type-body-xs text-text-muted"}>
              {s.label}
              <span className="sr-only">{s.done ? `, ${s.date}` : ", not yet"}</span>
            </span>
            <span aria-hidden className="type-body-xs text-text-muted">
              {s.date}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Figma's seller card: who sold the package, their rating, Visit store. */
function Seller({ pkg }: { pkg: OrderPackage }) {
  const store = pkg.store;
  if (!store?.slug || !store.name) return null;
  const rating = store.rating;
  return (
    <section aria-label={`Seller: ${store.name}`} className={cn(CARD, "flex flex-col gap-3")}>
      <div className="flex items-center gap-3">
        <Avatar name={store.name} src={store.logoUrl} tone="accent" />
        <p className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate type-label-m text-text-primary">{store.name}</span>
          <span className="flex items-center gap-1 type-body-xs text-text-secondary">
            {rating?.count ? (
              <>
                <Icon name="star-filled" size={12} className="text-icon-warning" />
                {rating.avg?.toFixed(1)} · {count.format(rating.count)} {rating.count === 1 ? "rating" : "ratings"}
              </>
            ) : (
              "No ratings yet"
            )}
          </span>
        </p>
      </div>
      <ButtonLink to={`/stores/${store.slug}`} variant="outline" size="m" icon="store" fullWidth>
        Visit store
      </ButtonLink>
    </section>
  );
}

/** Figma's payment card: the sums, then "Total paid with Maya" (or what's still to pay). */
function Payment({ order }: { order: Order }) {
  const method = order.payment.method;
  const total =
    order.status === "PENDING_PAYMENT"
      ? "Total to pay"
      : method === "COD"
        ? order.status === "COMPLETED"
          ? "Total paid on delivery"
          : "To pay on delivery"
        : order.payment.paidAt
          ? `Total paid with ${METHODS[method].short}`
          : "Total";
  return (
    <section aria-labelledby="payment-title" className={cn(CARD, "flex flex-col gap-2.5")}>
      <h2 id="payment-title" className="type-heading-h5 text-text-primary">
        Payment
      </h2>
      <Sums itemCount={order.itemCount} packageCount={order.packages.length} subtotal={order.totals.subtotalCentavos ?? 0} delivery={order.totals.deliveryCentavos ?? 0} />
      <hr className="border-border-default" />
      <p className="flex items-center justify-between gap-4">
        <span className="type-label-m text-text-primary">{total}</span>
        <span className="type-price-m text-text-primary">{peso(order.totals.totalCentavos ?? 0)}</span>
      </p>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        Loading your order…
      </p>
      <title>Order · Vendora</title>
      <Skeleton className="h-9 w-64" />
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}
