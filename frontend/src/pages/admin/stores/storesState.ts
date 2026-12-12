import type { components } from "@/api/schema";
import type { BadgeVariant } from "@/components/ui/Badge";
import { formatDay, formatMonth } from "@/lib/time";
import { accountText } from "../approvals/approvalsState";
import { listHref, type ListView } from "../parts/listView";

// Admin → Stores (/admin/stores, Support): live and suspended stores (applications stay on Seller approvals). What the
// list and one store's page show, and the addresses they live at. Pure helpers, unit-tested in storesState.test.ts.

export type StoreList = components["schemas"]["AdminStoreList"];
export type StoreRow = StoreList["items"][number];
export type AdminStore = components["schemas"]["AdminStore"];

export const STORE_TABS = ["all", "live", "suspended"] as const;
export type StoreTab = (typeof STORE_TABS)[number];
export type StoresView = ListView<StoreTab>;
export const STORE_TAB_LABEL: Record<StoreTab, string> = { all: "All", live: "Live", suspended: "Suspended" };

export const STORES_PATH = "/admin/stores";
export const storesHref = (view: StoresView): string => listHref(STORES_PATH, view, "all");
export const storeHref = (id: string): string => `${STORES_PATH}/${id}`;

const count = new Intl.NumberFormat("en-US");

/** Figma: Live, "Suspended by Support", "Down with the account" (and a second warning, from Moderation). */
export function storeStatus(s: { status: StoreRow["status"]; cause: StoreRow["suspendedCause"] }): { label: string; variant: BadgeVariant } {
  if (s.status === "APPROVED") return { label: "Live", variant: "success" };
  switch (s.cause) {
    case "ACCOUNT":
      return { label: "Down with the account", variant: "neutral" };
    case "WARNINGS":
      return { label: "Suspended for warnings", variant: "deal" };
    default:
      return { label: "Suspended by Support", variant: "deal" };
  }
}

/** Figma "4.9 ★"; a store nobody has rated yet says so instead of "0.0". */
export const ratingText = (r: StoreRow["rating"]): string => (r.count ? `${r.average.toFixed(1)} ★` : "No ratings");

export function storesEmptyText(view: StoresView): { title: string; message: string } {
  if (view.q) return { title: `No stores match “${view.q}”`, message: `Searched store names and addresses, and owners' names and emails${view.tab === "all" ? "" : `, in ${STORE_TAB_LABEL[view.tab]}`}. Applications are on Seller approvals.` };
  if (view.tab === "suspended") return { title: "No suspended stores", message: "Stores suspended by Support, for warnings, or together with their owner's account show here." };
  return { title: "No stores yet", message: "A store shows here once its application is approved." };
}

// --- one store ---

/** What Figma's warning says while a store is down, by its cause. */
export function suspensionText(s: Pick<AdminStore, "suspension">, now = new Date()): { title: string; reason: string | null; message: string } | null {
  const x = s.suspension;
  if (!x) return null;
  const day = x.at && formatDay(x.at, now);
  const on = day ? ` on ${day}` : "";
  const paused = "Shoppers can't see it; the seller still ships orders already paid; payouts are paused.";
  switch (x.cause) {
    case "ACCOUNT":
      return { title: `Down with its owner's account${day ? ` since ${day}` : ""}`, reason: null, message: "Shoppers can't see it, and the owner can't sign in. It comes back when their account is reactivated." };
    case "WARNINGS":
      return { title: `Suspended for a second warning${on}`, reason: x.reason, message: `${paused}${x.until ? ` It's live again by itself on ${formatDay(x.until, now)}.` : ""}` };
    default:
      return { title: `Suspended by Support${on}`, reason: x.reason, message: paused };
  }
}

/** Figma "vendora.ph/stores/urban-threads-ph · Fashion · ships from Pasig · approved Mar 2024", without the address. */
export const storeLine = (s: Pick<AdminStore, "category" | "shipsFrom" | "approvedAt">): string =>
  [s.category, s.shipsFrom && `ships from ${s.shipsFrom}`, s.approvedAt && `approved ${formatMonth(s.approvedAt)}`].filter(Boolean).join(" · ");

type TextFact = { label: string; value: string };
/** Figma's two columns (the owner, a link, is the page's own). */
export function storeFacts(s: AdminStore): { owner: TextFact[]; numbers: TextFact[] } {
  const r = s.rating;
  const ratings = r.count ? `${r.average.toFixed(1)} ★ · ${count.format(r.count)} ${r.count === 1 ? "rating" : "ratings"}` : "No ratings yet";
  return {
    owner: [
      { label: "Payout account", value: s.payoutAccount ? `${accountText(s.payoutAccount)} · ${s.payoutAccount.verified ? "verified" : "being checked"}` : "Not added" },
      { label: "Old addresses", value: s.previousAddresses.map((a) => `${a.slug} (until ${formatMonth(a.until)})`).join(", ") || "None" }
    ],
    numbers: [
      { label: "Live products", value: count.format(s.products) },
      { label: "Orders", value: count.format(s.orders) },
      { label: "Rating", value: `${ratings} · ${count.format(s.followers)} ${s.followers === 1 ? "follower" : "followers"}` },
      { label: "Warnings", value: s.warnings ? count.format(s.warnings) : "None" }
    ]
  };
}

// --- "Rename store" ---

export const NAME_MAX = 40;

/** The store's web address from its name, as the API makes it (backend seller.schemas.ts storeSlug): "Hearth & Home" → "hearth-home". */
export const storeSlug = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

/** The API's own rules and words for a name (whether it's taken or reserved, only the API knows). */
export function checkName(name: string, current: string): string | undefined {
  const n = name.trim();
  if (n.length < 3) return "Use at least 3 characters";
  if (n.length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &'.,-]*$/u.test(n)) return "Use letters, numbers, spaces and & ' . , -";
  if (storeSlug(n).length < 3) return "Use at least 3 letters or numbers";
  return n === current ? "That's already the store's name." : undefined;
}

/** Figma's helper: the new address while typing; a name that's only written differently keeps the address. */
export function addressHelper(name: string, currentSlug: string, host: string): string {
  const slug = storeSlug(name);
  if (slug.length < 3) return "The store's address is made from its name.";
  return slug === currentSlug ? `Same address: ${host}/stores/${slug}` : `New address: ${host}/stores/${slug}`;
}
