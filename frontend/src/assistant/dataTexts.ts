import type { AdminRole } from "@/auth/adminRoles";

// The words of "Ask your data" (Figma "Seller Dashboard" and "Admin Dashboard"). The API decides what each person may
// see (backend ai/sellerTools.ts, ai/adminTools.ts); these say so. Unit-tested in dataTexts.test.ts.

/** Seller Center or Admin. Also the API's name for each assistant. */
export type DataArea = "seller" | "admin";

type DataTexts = {
  subtitle: string;
  /** The line with the lock. */
  privacy: string;
  greeting: string;
  /** Questions to start with. */
  ideas: string[];
  /** In the dashboard card's question box (Figma), and shorter in the panel's: one line, also on a small phone. */
  cardPlaceholder: string;
  placeholder: string;
};

/** What each admin role adds to what every admin can ask. */
const BY_ROLE: Record<AdminRole, string> = {
  SUPPORT: "seller applications and account numbers",
  FINANCE: "payouts and refunds",
  MODERATION: "reported listings"
};
const list = new Intl.ListFormat("en-US", { type: "conjunction" });
const READ_ONLY = "I only look things up; I can't change anything.";

const SELLER: DataTexts = {
  subtitle: "Answers from your store's live data",
  privacy: "Answers use only your store's data · no buyer details",
  greeting: `Hi! Ask me about your store's sales, stock, orders to ship, payouts, reviews or visits. ${READ_ONLY}`,
  ideas: ["Which products will run out soon?", "Best sellers this month?", "Orders to ship today?", "Compare sales with last week"],
  cardPlaceholder: "Ask about sales, stock, orders or payouts…",
  placeholder: "Ask about sales, stock or orders…"
};

const ADMIN_PRIVACY = "Admin · whole marketplace · by your roles · audit-logged";

export function dataTexts(area: DataArea, roles: readonly AdminRole[] = []): DataTexts {
  if (area === "seller") return SELLER;
  const extra = (Object.keys(BY_ROLE) as AdminRole[]).filter((r) => roles.includes(r)).map((r) => BY_ROLE[r]);
  return {
    subtitle: "Answers from live marketplace data",
    privacy: ADMIN_PRIVACY,
    greeting: `Hi! Ask me about Vendora's sales, late shipping and stores${extra.length ? `. Your roles add ${list.format(extra)}` : ""}. ${READ_ONLY}`,
    ideas: ["Late shippers this week?", "Sales by region?", "What's waiting for admins?"],
    cardPlaceholder: "Ask about sales, stores, shipping…",
    placeholder: "Ask about sales, stores, shipping…"
  };
}

/** The dashboard card's lock line: a seller's names the store (Figma). */
export const cardPrivacy = (storeName: string | null): string => (storeName ? `Answers use only ${storeName}'s data · no buyer details` : ADMIN_PRIVACY);
