import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useLocation, useParams } from "react-router";
import { ApiError } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { useDashTitle } from "@/components/layout/dashSlots";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Modal, type ModalTone } from "@/components/ui/Modal";
import { RadioCards } from "@/components/ui/RadioCards";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { formatDate, formatDayTime } from "@/lib/time";
import { DESKTOP, useMediaQuery } from "@/lib/useMediaQuery";
import { LoadError } from "@/pages/account/security/parts";
import { Thumb } from "@/pages/orders/OrderParts";
import { CARD } from "../onboarding/OnboardingParts";
import { Section } from "../products/ProductFormParts";
import { useCancelOrder, useSellerOrder, useShipOrder } from "./ordersApi";
import { statusBadge } from "./ordersState";
import {
  CANCEL_REASONS,
  cancelledText,
  cancelText,
  checkShip,
  COURIERS,
  earningsView,
  itemLine,
  itemsTitle,
  ordersWithStoreText,
  shipBody,
  shipByBadge,
  shipErrorsFromApi,
  shipForm,
  shippedText,
  shipToLines,
  slipWeight,
  timelineRows,
  type CancelReason,
  type SellerOrder,
  type ShipErrors,
  type ShipField,
  type ShipForm,
  type TimelineRow
} from "./orderState";

/** Figma: the main column, and a 380 px side column (Customer, Ship to, Your earnings); one column below 1280 px. */
const COLUMNS = "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-6";
const FIELD_ID: Record<ShipField, string> = { courier: "ship-courier", trackingNumber: "ship-tracking", weight: "ship-weight" };
type Notice = { tone: "success" | "danger"; title: string; message: string };

/**
 * /seller/orders/:id (Figma "Seller Order Detail — Desktop" and "Cancel Order Modal"; phones, and the states Figma
 * doesn't draw, decided 2026-12-11). The items, "Ship this order" (then the shipment, fixable until it's delivered), the
 * timeline, the customer, where it goes and what the seller earns. "Cancel order" asks why in the shared Modal; "Print
 * packing slip" prints a black-and-white slip without prices. Links from the list's "Ship" button end in #ship.
 */
export default function OrderPage() {
  const { id = "" } = useParams();
  const order = useSellerOrder(id);
  const missing = order.error instanceof ApiError && (order.error.status === 404 || order.error.status === 400);
  if (missing) return <NotFound />;
  if (order.data) return <OrderView key={order.data.id} order={order.data} reload={() => void order.refetch()} />;
  if (order.isError) return <LoadError what="this order" onRetry={() => void order.refetch()} />;
  return <Loading />;
}

function OrderView({ order, reload }: { order: SellerOrder; reload: () => void }) {
  useDashTitle(`Order #${order.number}`);
  const wide = useMediaQuery(DESKTOP);
  const now = new Date();
  const [form, setForm] = useState<ShipForm>(() => shipForm(order));
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const printable = !order.shipTo.hidden;
  const badge = statusBadge(order);

  // From the list's "Ship" button (…#ship): straight to the form.
  // Once, when the page opens (not again after each change).
  const { hash } = useLocation();
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || hash !== "#ship" || !order.canShip) return;
    jumped.current = true;
    const courier = document.getElementById(FIELD_ID.courier);
    courier?.focus({ preventScroll: true });
    courier?.scrollIntoView({ block: "center" });
  }, [hash, order.canShip]);

  const show = (next: Notice) => setNotice(next);
  // The form the focus was in may be gone (shipped): the note takes it, so keyboard and screen reader users hear it.
  // After React has drawn it (an effect, not a timer that can run first).
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);
  const onSaved = (before: SellerOrder, after: SellerOrder) => {
    setEditing(false);
    setForm(shipForm(after));
    show({ tone: "success", ...shippedText(before, after) });
  };
  const onConflict = (message: string) => {
    show({ tone: "danger", title: editing ? "We couldn't save the shipping details" : "We couldn't mark it as shipped", message });
    setEditing(false);
    reload();
  };
  const startEditing = () => {
    setForm(shipForm(order));
    setEditing(true);
    setNotice(null);
    requestAnimationFrame(() => document.getElementById(FIELD_ID.courier)?.focus());
  };

  const actions = (
    <>
      <Badge variant={badge.variant}>{badge.label}</Badge>
      {order.canCancel && (
        <Button variant="ghost" size="m" onClick={() => setCancelling(true)}>
          Cancel order
        </Button>
      )}
      {printable && (
        <Button variant="outline" size="m" onClick={() => window.print()}>
          Print packing slip
        </Button>
      )}
    </>
  );

  return (
    <>
      <PageActions phone={false}>{actions}</PageActions>
      {!wide && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {notice && (
        <div ref={noticeRef} tabIndex={-1} className="outline-none">
          <Alert tone={notice.tone} role={notice.tone === "danger" ? "alert" : "status"} title={notice.title}>
            {notice.message}
          </Alert>
        </div>
      )}
      <StatusNote order={order} />
      <div className={COLUMNS}>
        <div className="flex min-w-0 flex-col gap-5">
          <ItemsCard order={order} />
          {order.canShip || (editing && order.canEditShipment) ? (
            <ShipCard order={order} form={form} setForm={setForm} editing={editing} onSaved={onSaved} onConflict={onConflict} onStop={() => setEditing(false)} now={now} />
          ) : (
            order.shipment && <ShipmentCard order={order} onEdit={startEditing} now={now} />
          )}
          <TimelineCard rows={timelineRows(order, now)} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <CustomerCard order={order} />
          <ShipToCard order={order} />
          <EarningsCard order={order} now={now} />
        </div>
      </div>
      <CancelModal order={order} open={cancelling} onOpenChange={setCancelling} reload={reload} />
      {printable && <PackingSlip order={order} weight={slipWeight(form, order)} />}
    </>
  );
}

/** What Figma doesn't draw: a late order (and when it's cancelled automatically), and a cancelled one. */
function StatusNote({ order }: { order: SellerOrder }) {
  if (order.status === "PREPARING" && order.late) {
    return (
      <Alert tone="danger" title="This order is late">
        {order.autoCancelAt
          ? `Ship it as soon as you can. If it isn't shipped by ${formatDayTime(order.autoCancelAt)}, it's cancelled automatically and the buyer is refunded.`
          : "Ship it as soon as you can, or it's cancelled automatically and the buyer is refunded."}
      </Alert>
    );
  }
  if (order.status === "CANCELLED" && order.cancellation) {
    // On Seller Center's grey background the grey info box would vanish: white with a line, like StoreNote.
    return (
      <Alert tone="info" title="This order was cancelled" className="bg-bg-page! inset-ring inset-ring-border-default">
        {order.cancellation.message} · {formatDayTime(order.cancellation.at)}
      </Alert>
    );
  }
  return null;
}

/** Figma "Items to ship (2)": a 56 px photo, the name, "Midnight Black · Qty 1" and the line's price. */
function ItemsCard({ order }: { order: SellerOrder }) {
  return (
    <Section title={itemsTitle(order)}>
      <ul className="flex flex-col gap-3">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3">
            <Thumb url={item.imageUrl} className="size-14" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="type-label-s text-text-primary">{item.title}</p>
              <p className="type-body-xs text-text-secondary">{itemLine(item)}</p>
            </div>
            <p className="shrink-0 type-label-m text-text-primary">{peso(item.lineTotalCentavos)}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

type ShipCardProps = {
  order: SellerOrder;
  form: ShipForm;
  setForm: (next: ShipForm) => void;
  editing: boolean;
  onSaved: (before: SellerOrder, after: SellerOrder) => void;
  onConflict: (message: string) => void;
  onStop: () => void;
  now: Date;
};

/**
 * Figma "Ship this order": courier and tracking number side by side, the package weight (started from the items'
 * weights), "Mark as shipped" and what the buyer gets. The same form fixes a typo once it's shipped ("Edit").
 */
function ShipCard({ order, form, setForm, editing, onSaved, onConflict, onStop, now }: ShipCardProps) {
  const ship = useShipOrder(order.id);
  const [errors, setErrors] = useState<ShipErrors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const due = editing ? null : shipByBadge(order, now);
  const change = (field: ShipField, value: string) => {
    setForm({ ...form, [field]: value });
    if (errors[field]) setErrors({ ...errors, [field]: undefined });
  };
  const focusFirst = (found: ShipErrors) => {
    const first = (["courier", "trackingNumber", "weight"] as const).find((f) => found[f]);
    if (first) requestAnimationFrame(() => document.getElementById(FIELD_ID[first])?.focus());
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFailed(null);
    const found = checkShip(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return focusFirst(found);
    const before = order;
    ship.mutate(shipBody(form), {
      onSuccess: (after) => onSaved(before, after),
      onError: (err) => {
        const fields = err instanceof ApiError ? shipErrorsFromApi(err.fields) : {};
        if (Object.keys(fields).length > 0) {
          setErrors(fields);
          focusFirst(fields);
        } else if (err instanceof ApiError && err.status === 409) {
          onConflict(err.message); // cancelled or delivered meanwhile: the page shows it as it is now
        } else {
          setFailed(err.message);
        }
      }
    });
  };
  return (
    <section aria-labelledby="ship-title" className={cn(CARD, "flex flex-col gap-4 p-5 sm:p-6")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="ship-title" className="type-heading-h4 text-text-primary">
          {editing ? "Edit shipping details" : "Ship this order"}
        </h2>
        {due && <Badge variant={due.urgent ? "deal" : "neutral"}>{due.label}</Badge>}
      </div>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField id={FIELD_ID.courier} label="Courier" value={form.courier} onChange={(e) => change("courier", e.target.value)} error={errors.courier}>
            <option value="" disabled>
              Select courier
            </option>
            {COURIERS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
          <FormField
            id={FIELD_ID.trackingNumber}
            label="Tracking number"
            value={form.trackingNumber}
            onChange={(e) => change("trackingNumber", e.target.value)}
            placeholder="7720 1934 5512"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            error={errors.trackingNumber}
          />
        </div>
        <FormField
          id={FIELD_ID.weight}
          label="Package weight"
          value={form.weight}
          onChange={(e) => change("weight", e.target.value)}
          inputMode="decimal"
          placeholder="0.9"
          trailing={<span className="type-body-s text-text-secondary">kg</span>}
          helper="Optional · printed on the packing slip"
          error={errors.weight}
        />
        {failed && (
          <Alert tone="danger" role="alert" title={editing ? "We couldn't save the shipping details" : "We couldn't mark it as shipped"}>
            {failed}
          </Alert>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {editing ? (
            <div className="flex shrink-0 gap-3">
              <Button type="submit" variant="primary" size="m" busy={ship.isPending}>
                Save changes
              </Button>
              <Button variant="ghost" size="m" disabled={ship.isPending} onClick={onStop}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button type="submit" variant="primary" size="m" icon="truck" busy={ship.isPending} className="shrink-0">
              Mark as shipped
            </Button>
          )}
          <p className="type-body-xs text-text-secondary">
            {editing ? "If the courier or tracking number changes, the buyer gets an email with the new details." : "The buyer gets an email with the courier and tracking number, and can track it on the order page."}
          </p>
        </div>
      </form>
    </section>
  );
}

/** Once shipped (decided 2026-12-11): what was sent, and "Edit" to fix a typo until it's delivered. */
function ShipmentCard({ order, onEdit, now }: { order: SellerOrder; onEdit: () => void; now: Date }) {
  const s = order.shipment;
  if (!s) return null;
  return (
    <Section
      title="Shipment"
      aside={
        order.canEditShipment && (
          <Button variant="outline" size="s" icon="pencil" onClick={onEdit}>
            Edit<span className="sr-only"> shipping details</span>
          </Button>
        )
      }
    >
      <dl className="flex flex-col gap-2.5">
        <Row label="Courier" value={s.courier} />
        <Row label="Tracking number" value={s.trackingNumber} />
        {s.packageWeightGrams !== null && <Row label="Package weight" value={`${s.packageWeightGrams / 1000} kg`} />}
        {order.shippedAt && <Row label="Shipped" value={formatDayTime(order.shippedAt, now)} />}
      </dl>
      {order.canEditShipment && <p className="type-body-xs text-text-secondary">You can fix a typo until the order is delivered. The buyer is told about the change.</p>}
    </Section>
  );
}

/** Figma's key–value rows: the label in Body/S grey, the value in Label/M; `big` is a total, under a line. */
function Row({ label, value, muted, big }: { label: string; value: string; muted?: boolean; big?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-4", big && "border-t border-border-default pt-2.5")}>
      <dt className={big ? "type-label-m text-text-primary" : "type-body-s text-text-secondary"}>{label}</dt>
      <dd className={cn(big ? "type-price-m" : "type-label-m", muted ? "text-text-secondary" : "text-text-primary", "text-right")}>{value}</dd>
    </div>
  );
}

const ROW_TONE: Record<TimelineRow["tone"], string> = {
  ok: "bg-bg-success-subtle text-icon-success",
  info: "bg-bg-muted text-icon-primary",
  warn: "bg-bg-warning-subtle text-icon-warning",
  danger: "bg-bg-danger-subtle text-icon-danger"
};

/** Figma's timeline card: a round icon, what happened and when; the last row is what's next. */
function TimelineCard({ rows }: { rows: TimelineRow[] }) {
  return (
    <section aria-labelledby="timeline-title" className={cn(CARD, "px-5 py-2 sm:px-6")}>
      <h2 id="timeline-title" className="sr-only">
        Timeline
      </h2>
      <ol>
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 border-b border-border-default py-3 last:border-b-0">
            <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", ROW_TONE[r.tone])}>
              <Icon name={r.icon} size={18} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="type-label-s text-text-primary">
                {r.next && <span className="sr-only">Next: </span>}
                {r.title}
              </p>
              <p className="type-body-xs text-text-secondary">{r.sub}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Figma: the buyer's initials, "Maria S." and how many orders they've placed with this store. */
function CustomerCard({ order }: { order: SellerOrder }) {
  return (
    <section aria-labelledby="customer-title" className={cn(CARD, "flex items-center gap-3 p-5 sm:p-6")}>
      <h2 id="customer-title" className="sr-only">
        Customer
      </h2>
      <Avatar name={order.customer.name} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="type-label-m text-text-primary">{order.customer.name}</p>
        <p className="type-body-xs text-text-secondary">{ordersWithStoreText(order.customer.ordersWithStore)}</p>
      </div>
    </section>
  );
}

function ShipToCard({ order }: { order: SellerOrder }) {
  const [first, ...rest] = shipToLines(order.shipTo);
  return (
    <Section title="Ship to" gap="gap-2">
      <address className="flex flex-col not-italic type-body-s text-text-secondary">
        <span className="text-text-primary">{first}</span>
        {rest.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </address>
      {order.shipTo.hidden && <p className="type-body-xs text-text-secondary">The full address is hidden once an order is delivered or cancelled.</p>}
    </Section>
  );
}

/** Figma "Your earnings": items subtotal − Vendora's fee = what the seller receives, and when. */
function EarningsCard({ order, now }: { order: SellerOrder; now: Date }) {
  const e = order.earnings;
  const view = earningsView(e, now);
  return (
    <Section title="Your earnings" gap="gap-2.5">
      <dl className="flex flex-col gap-2.5">
        <Row label="Items subtotal" value={peso(e.subtotalCentavos)} />
        <Row label={view.feeLabel} value={`−${peso(e.feeCentavos)}`} muted />
        <Row label="You'll receive" value={peso(view.receiveCentavos)} big />
      </dl>
      <p className="type-body-xs text-text-secondary">{view.note}</p>
    </Section>
  );
}

type CancelResult = { tone: ModalTone; title: string; message: string };

/**
 * Figma "Cancel Order Modal": why (three reasons), what the buyer gets back, then the result in the same Modal (project rule).
 * A package that shipped meanwhile can't be cancelled: the Modal says so and the page shows it as it is now.
 */
function CancelModal({ order, open, onOpenChange, reload }: { order: SellerOrder; open: boolean; onOpenChange: (open: boolean) => void; reload: () => void }) {
  const cancel = useCancelOrder(order.id);
  const formId = useId();
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState<string | null>(null);
  const [result, setResult] = useState<CancelResult | null>(null);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setReason(null);
      setError(undefined);
      setFailed(null);
      setResult(null);
    }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!reason) return setError("Choose a reason");
    setFailed(null);
    const before = order;
    cancel.mutate(reason, {
      onSuccess: () => setResult({ tone: "success", title: `Order #${before.number} is cancelled`, message: cancelledText(reason, before) }),
      onError: (err) => {
        if (err instanceof ApiError && err.status === 409) {
          setResult({ tone: "danger", title: "This order can't be cancelled", message: err.message });
          reload();
        } else setFailed(err.message);
      }
    });
  };
  if (result) return <Modal open={open} onOpenChange={close} tone={result.tone} title={result.title} description={result.message} />;
  return (
    <Modal
      open={open}
      onOpenChange={close}
      icon={null}
      size="l"
      tone="danger"
      title={`Cancel order #${order.number}?`}
      description={cancelText(order)}
      formId={formId}
      confirmLabel="Cancel order"
      cancelLabel="Keep order"
      busy={cancel.isPending}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-3">
        <RadioCards
          legend="Why are you cancelling?"
          name="cancel-reason"
          value={reason}
          onChange={(next) => {
            setReason(next);
            setError(undefined);
          }}
          options={CANCEL_REASONS}
          error={error}
        />
        {failed && (
          <Alert tone="danger" role="alert" title="We couldn't cancel the order">
            {failed}
          </Alert>
        )}
      </form>
    </Modal>
  );
}

/**
 * "Print packing slip" (decided 2026-12-11, not in Figma): black and white, no prices (parcels are often gifts). The
 * store and where it ships from, the order and its date, where it goes, the items with their SKUs, and the weight.
 * It sits directly in <body>: the print stylesheet (index.css .vd-print) hides everything else on paper.
 */
function PackingSlip({ order, weight }: { order: SellerOrder; weight: string | null }) {
  const pieces = order.items.reduce((n, i) => n + i.quantity, 0);
  return createPortal(
    <div className="vd-print" data-testid="packing-slip">
      <header className="flex items-start justify-between gap-6 border-b-2 border-current pb-3">
        <div>
          <p className="type-heading-h3">{order.store.name}</p>
          {order.store.shipsFrom && <p className="type-body-s">Ships from {order.store.shipsFrom}</p>}
        </div>
        <div className="text-right">
          <p className="type-heading-h4">Packing slip</p>
          <p className="type-body-s">Order #{order.number}</p>
          <p className="type-body-s">Placed {formatDate(order.placedAt)}</p>
        </div>
      </header>
      <section className="flex flex-col gap-1 py-4">
        <h2 className="type-label-m">Ship to</h2>
        {shipToLines(order.shipTo).map((line) => (
          <p key={line} className="type-body-m">
            {line}
          </p>
        ))}
        <p className="type-body-s">
          {order.deliveryOption === "EXPRESS" ? "Express delivery" : "Standard delivery"}
          {order.shipment ? ` · ${order.shipment.courier} · tracking ${order.shipment.trackingNumber}` : ""}
        </p>
      </section>
      <table className="type-body-s">
        <thead>
          <tr>
            <th>Item</th>
            <th>Option</th>
            <th>SKU</th>
            <th>Qty</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id}>
              <td>{i.title}</td>
              <td>{i.variantName || "—"}</td>
              <td>{i.sku}</td>
              <td>{i.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pt-3 type-body-s">
        {pieces} {pieces === 1 ? "piece" : "pieces"}
        {weight ? ` · Package weight ${weight}` : ""}
      </p>
      <p className="pt-8 type-body-s">Thank you for shopping with {order.store.name} on Vendora.</p>
    </div>,
    document.body
  );
}

function NotFound() {
  return (
    <section aria-labelledby="order-missing" className={cn(CARD, "flex flex-col items-center gap-3 px-6 py-12 text-center")}>
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="cart" size={26} />
      </span>
      <h2 id="order-missing" className="type-heading-h4 text-text-primary">
        This order isn't in your store
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">The link may be wrong, or the order belongs to another store.</p>
      <ButtonLink to="/seller/orders" variant="outline">
        Back to orders
      </ButtonLink>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className={COLUMNS}>
      <p role="status" className="sr-only">
        Loading the order…
      </p>
      <div className="flex flex-col gap-5">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
      <div className="flex flex-col gap-5">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
