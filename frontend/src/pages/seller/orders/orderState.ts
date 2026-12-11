import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import { peso } from "@/lib/money";
import { formatDay, formatDayTime, formatTime } from "@/lib/time";
import { barangayText, formatPhone } from "@/pages/account/addresses/addressUtils";
import { kgInput, parseKg } from "../products/productFormState";

export type SellerOrder = components["schemas"]["SellerOrder"];
export type ShipmentInput = components["schemas"]["ShipmentInput"];
export type CancelReason = components["schemas"]["SellerCancelInput"]["reason"];
export type Courier = ShipmentInput["courier"];

/** The API's couriers (orders.schemas.ts COURIERS), in its order. */
export const COURIERS: readonly Courier[] = ["J&T Express", "LBC", "Ninja Van", "Flash Express", "2GO Express", "GoGo Xpress"];

// --- "Ship this order" (and fixing the details until it's delivered) ---

export type ShipForm = { courier: Courier | ""; trackingNumber: string; weight: string };
export type ShipField = "courier" | "trackingNumber" | "weight";
export type ShipErrors = Partial<Record<ShipField, string>>;

/** The form's starting values: the saved shipment, or the items' weights added up (Figma: "0.9 kg"). */
export function shipForm(order: Pick<SellerOrder, "shipment" | "suggestedWeightGrams">): ShipForm {
  const grams = order.shipment ? order.shipment.packageWeightGrams : order.suggestedWeightGrams;
  // The saved courier is one of the list (the API only takes those); anything else starts empty.
  const courier = COURIERS.find((c) => c === order.shipment?.courier) ?? "";
  return { courier, trackingNumber: order.shipment?.trackingNumber ?? "", weight: grams ? kgInput(grams) : "" };
}

/** The API keeps a tracking number as letters and digits only: "7720 1934-5512" → "772019345512". */
export const cleanTracking = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();

/** The weight typed, in grams, when it's one the API takes (1 g to 100 kg); otherwise null. */
export function weightGrams(text: string): number | null {
  const grams = parseKg(text);
  return grams !== null && Number.isInteger(grams) && grams >= 1 && grams <= 100_000 ? grams : null;
}

/** The API's rules (orders.schemas.ts shipmentSchema), in its words, checked before sending. */
export function checkShip(form: ShipForm): ShipErrors {
  const errors: ShipErrors = {};
  if (!form.courier) errors.courier = "Choose a courier";
  const tracking = cleanTracking(form.trackingNumber);
  if (!tracking) errors.trackingNumber = "Enter the tracking number";
  else if (form.trackingNumber.length > 60 || !/^[A-Z0-9]{6,30}$/.test(tracking)) errors.trackingNumber = "Enter the tracking number from the courier's receipt: 6–30 letters and digits";
  const grams = parseKg(form.weight);
  if (grams !== null && weightGrams(form.weight) === null) errors.weight = !Number.isNaN(grams) && grams > 100_000 ? "A package can weigh up to 100 kg" : "Enter the weight in kg, like 0.9";
  return errors;
}

export const shipBody = (form: ShipForm): ShipmentInput => ({
  courier: form.courier as Courier,
  trackingNumber: cleanTracking(form.trackingNumber),
  packageWeightGrams: weightGrams(form.weight)
});

/** The API's field names → the form's ("packageWeightGrams" is typed in kg here). */
export function shipErrorsFromApi(fields: { path: string; message: string }[]): ShipErrors {
  const errors: ShipErrors = {};
  for (const f of fields) {
    const key: ShipField | null = f.path === "courier" ? "courier" : f.path === "trackingNumber" ? "trackingNumber" : f.path === "packageWeightGrams" ? "weight" : null;
    if (key && !errors[key]) errors[key] = f.message;
  }
  return errors;
}

/** What the green note says after saving: shipped, or the details fixed (the buyer is emailed only when they changed). */
export function shippedText(before: Pick<SellerOrder, "shipment">, after: Pick<SellerOrder, "shipment">): { title: string; message: string } {
  if (!before.shipment) return { title: "Marked as shipped", message: "The buyer gets an email with the courier and tracking number." };
  const told = before.shipment.courier !== after.shipment?.courier || before.shipment.trackingNumber !== after.shipment?.trackingNumber;
  return { title: "Shipping details saved", message: told ? "The buyer gets an email with the new details." : "The courier and tracking number didn't change, so the buyer isn't emailed." };
}

// --- dates ---

/** "today, 6:00 PM", "tomorrow, 6:00 PM", "Nov 19, 6:00 PM": when something is due, in the visitor's time. */
export function dueText(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (at.toDateString() === now.toDateString()) return `today, ${formatTime(iso)}`;
  if (at.toDateString() === tomorrow.toDateString()) return `tomorrow, ${formatTime(iso)}`;
  return formatDayTime(iso, now);
}

/** Figma's badge on "Ship this order": "Ship by today, 6:00 PM" (red when it's today or late). */
export function shipByBadge(order: Pick<SellerOrder, "shipBy" | "late">, now = new Date()): { label: string; urgent: boolean } | null {
  if (!order.shipBy) return null;
  if (order.late) return { label: `Late · was due ${dueText(order.shipBy, now)}`, urgent: true };
  const text = dueText(order.shipBy, now);
  return { label: `Ship by ${text}`, urgent: text.startsWith("today") };
}

// --- what the page shows ---

/** "Items to ship (2)" while it's to ship, "Items (2)" after: the number of pieces. */
export function itemsTitle(order: Pick<SellerOrder, "status" | "items">): string {
  const units = order.items.reduce((n, i) => n + i.quantity, 0);
  return order.status === "PREPARING" ? `Items to ship (${units})` : `Items (${units})`;
}

/** Figma: "Midnight Black · Qty 1" ("Qty 1" alone for a product without options). */
export const itemLine = (item: Pick<SellerOrder["items"][number], "variantName" | "quantity">) => (item.variantName ? `${item.variantName} · Qty ${item.quantity}` : `Qty ${item.quantity}`);

/** "3 orders with your store"; the first one says so. */
export const ordersWithStoreText = (n: number) => (n <= 1 ? "First order with your store" : `${n} orders with your store`);

/**
 * Figma's "Ship to": "Maria Santos · 0917 555 0142", then the street, barangay, city, province (Metro Manila when there's
 * none) and postal code. Once delivered or cancelled the API sends only the name and the area.
 */
export function shipToLines(to: SellerOrder["shipTo"]): string[] {
  const area = to.province ?? (to.region === "NCR" ? "Metro Manila" : to.region);
  if (to.hidden) return [to.name, `${to.city}, ${area}`];
  const street = [to.street, to.barangay ? barangayText(to.barangay) : null].filter(Boolean).join(", ");
  return [[to.name, to.phone ? formatPhone(to.phone) : null].filter(Boolean).join(" · "), street, `${to.city}, ${area}${to.postalCode ? ` ${to.postalCode}` : ""}`].filter(Boolean);
}

/**
 * Figma's "Your earnings": the fee's label, what "You'll receive" shows and the note under it. A cancelled order earns
 * nothing, so it shows ₱0 (the API's net is what it would have earned).
 */
export function earningsView(e: SellerOrder["earnings"], now = new Date()): { feeLabel: string; receiveCentavos: number; note: string } {
  const feeLabel = e.feePercent > 0 ? `Vendora fee (${e.feePercent}%)` : "Vendora fee (free in your first 30 days)";
  const note =
    e.status === "cancelled"
      ? "Cancelled orders don't earn anything."
      : e.status === "available"
        ? "Added to your payout balance."
        : e.status === "on_hold" && e.availableAt
          ? `Released to your payout balance on ${formatDay(e.availableAt, now)}.`
          : "Released to your payout account 7 days after delivery.";
  return { feeLabel, receiveCentavos: e.status === "cancelled" ? 0 : e.netCentavos, note };
}

export type TimelineRow = { key: string; icon: IconName; tone: "ok" | "info" | "warn" | "danger"; title: string; sub: string; next?: boolean };

const ROW_LOOK: Record<SellerOrder["timeline"][number]["type"], { icon: IconName; tone: TimelineRow["tone"] }> = {
  paid: { icon: "circle-check", tone: "ok" },
  placed: { icon: "banknote", tone: "info" },
  shipped: { icon: "truck", tone: "ok" },
  delivered: { icon: "package", tone: "ok" },
  cancelled: { icon: "circle-x", tone: "danger" }
};

/** Figma's timeline: what happened (oldest first), then what's next, highlighted ("Waiting for you to ship · Ship by …"). */
export function timelineRows(order: Pick<SellerOrder, "timeline" | "next" | "status" | "late">, now = new Date()): TimelineRow[] {
  const rows: TimelineRow[] = order.timeline.map((t, i) => ({ key: `${t.type}-${i}`, ...ROW_LOOK[t.type], title: t.message, sub: formatDayTime(t.at, now) }));
  const next = order.next;
  if (next) {
    const sub =
      order.status === "PREPARING"
        ? order.late
          ? `It was due ${formatDayTime(next.by, now)}`
          : `Ship by ${formatDayTime(next.by, now)}`
        : order.status === "SHIPPED"
          ? `Or confirmed automatically on ${formatDay(next.by, now)}`
          : `On ${formatDay(next.by, now)}`;
    rows.push({ key: "next", icon: "clock", tone: order.late ? "danger" : "warn", title: next.message, sub, next: true });
  }
  return rows;
}

// --- Cancel order ---

/** Figma's three reasons (the API's SellerCancelInput). */
export const CANCEL_REASONS: { value: CancelReason; title: string; description: string }[] = [
  { value: "OUT_OF_STOCK", title: "Out of stock", description: "We'll set these items' stock to 0 so nobody else orders them" },
  { value: "CANNOT_SHIP_TO_ADDRESS", title: "Can't ship to this address", description: "The courier doesn't deliver there" },
  { value: "BUYER_ASKED", title: "Buyer asked to cancel", description: "The buyer contacted you before you shipped" }
];

/**
 * The Modal's message. The amount comes from the API (items + delivery fee). With cash on delivery nothing was paid;
 * an API without the amount yet (an older version) gets the same words without the number.
 */
export function cancelText(order: Pick<SellerOrder, "paymentMethod" | "cancelRefundCentavos">): string {
  const refund = order.cancelRefundCentavos ?? null;
  if (order.paymentMethod === "COD") return "The buyer hasn't paid yet (cash on delivery), so there's nothing to refund. They get an email with your reason. This can't be undone.";
  if (refund === null) return "The buyer gets a full refund for these items and their delivery fee, and an email with your reason. This can't be undone.";
  return `The buyer gets ${peso(refund)} back and an email with your reason. This can't be undone.`;
}

/** The result, in the same Modal: what happened to the money and the stock. */
export function cancelledText(reason: CancelReason, before: Pick<SellerOrder, "paymentMethod" | "cancelRefundCentavos">): string {
  const refund = before.cancelRefundCentavos ?? null;
  const money = before.paymentMethod === "COD" ? "We emailed the buyer your reason." : refund !== null ? `We're refunding ${peso(refund)} to the buyer and emailed them your reason.` : "We're refunding the buyer and emailed them your reason.";
  return reason === "OUT_OF_STOCK" ? `${money} These items' stock is now 0.` : money;
}

// --- the packing slip ---

/** The weight the slip prints, "0.9 kg": what's typed in the form (when it's valid), else the saved one. */
export function slipWeight(form: ShipForm, order: Pick<SellerOrder, "shipment">): string | null {
  const grams = weightGrams(form.weight) ?? order.shipment?.packageWeightGrams ?? null;
  return grams ? `${kgInput(grams)} kg` : null;
}
