import type { components } from "@/api/schema";
import type { BadgeVariant } from "@/components/ui/Badge";
import type { SellerStore } from "../onboarding/onboardingState";

export type SellerProductList = components["schemas"]["SellerProductList"];
export type ProductRow = SellerProductList["items"][number];
export type ProductStatus = ProductRow["status"];

/** A suspended or rejected store can look at its products but not add or change them (the API refuses). */
export const storeLocked = (store: SellerStore | null) => store?.status === "SUSPENDED" || store?.status === "REJECTED";

// --- the list's tab, search, category and page live in the address: /seller/products?tab=drafts&q=aura&page=2 ---

export const PRODUCT_TABS = ["all", "active", "drafts", "out_of_stock"] as const;
export type ProductsTab = (typeof PRODUCT_TABS)[number];
export type ProductsView = { tab: ProductsTab; q: string; category: string; page: number };
export const ALL_PRODUCTS: ProductsView = { tab: "all", q: "", category: "", page: 1 };

export const TAB_LABEL: Record<ProductsTab, string> = { all: "All", active: "Active", drafts: "Drafts", out_of_stock: "Out of stock" };
/** The API's limits (GET /seller/products): 50 pages, 100 characters. */
const MAX_PAGE = 50;
const MAX_Q = 100;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const count = new Intl.NumberFormat("en-US");

export function parseProductsView(params: URLSearchParams): ProductsView {
  const tab = params.get("tab") ?? "";
  const category = params.get("category") ?? "";
  const page = Number(params.get("page"));
  return {
    tab: (PRODUCT_TABS as readonly string[]).includes(tab) ? (tab as ProductsTab) : "all",
    q: (params.get("q") ?? "").trim().slice(0, MAX_Q),
    category: SLUG.test(category) ? category : "",
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The defaults are left out: "/seller/products", "/seller/products?tab=drafts&q=aura&page=2". */
export function productsHref(view: ProductsView): string {
  const params = new URLSearchParams();
  if (view.tab !== "all") params.set("tab", view.tab);
  if (view.q) params.set("q", view.q);
  if (view.category) params.set("category", view.category);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `/seller/products?${query}` : "/seller/products";
}

/** Figma: "All (148)", "Drafts (9)": the counts are rows (one per variant) in the whole store. */
export const tabCount = (tab: ProductsTab, counts: SellerProductList["counts"] | undefined) => (counts ? ` (${count.format(counts[tab])})` : undefined);

/** Figma's status badges: Active green, Draft grey, Out of stock red. */
export const PRODUCT_STATUS: Record<ProductStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "success" },
  draft: { label: "Draft", variant: "neutral" },
  out_of_stock: { label: "Out of stock", variant: "deal" },
  inactive: { label: "Hidden", variant: "neutral" },
  removed: { label: "Removed", variant: "danger" }
};

/** "AuraSound Pro Wireless Headphones · Black" (a product without variants yet: just its title). */
export const rowName = (row: Pick<ProductRow, "title" | "variantName">) => (row.variantName ? `${row.title} · ${row.variantName}` : row.title);

/** The Stock column: "42 in stock", "9 left" (with a Low badge, under 10), "0"; null for a draft without variants. */
export function stockView(row: Pick<ProductRow, "stock" | "stockLeft">): { text: string; low: boolean } | null {
  if (row.stock === null) return null;
  if (row.stockLeft !== null) return { text: `${count.format(row.stockLeft)} left`, low: true };
  if (row.stock === 0) return { text: "0", low: false };
  return { text: `${count.format(row.stock)} in stock`, low: false };
}

/** Sold in the last 30 days; a draft hasn't been on sale ("—"). */
export const soldText = (row: Pick<ProductRow, "status" | "sold30d">) => (row.status === "draft" ? "—" : count.format(row.sold30d));

/** "Showing 1–20 of 148" under a list (products, orders). */
export function showingText(data: Pick<SellerProductList, "page" | "pageSize" | "totalItems"> & { items: readonly unknown[] }): string {
  const first = (data.page - 1) * data.pageSize + 1;
  return `Showing ${count.format(first)}–${count.format(first + data.items.length - 1)} of ${count.format(data.totalItems)}`;
}

export const filtered = (view: ProductsView) => view.tab !== "all" || view.q !== "" || view.category !== "";

/** What an empty list says: about the search, the category, the tab, or no products at all. */
export function emptyText(view: ProductsView): { title: string; message: string } {
  if (view.q) return { title: `No products match “${view.q}”`, message: "Try another word from the name, or a SKU like SC-AURA-PRO-BLK." };
  if (view.category) return { title: "No products in this category", message: "Choose another category, or see all your products." };
  if (view.tab === "active") return { title: "No active products", message: "Published products with stock show here." };
  if (view.tab === "drafts") return { title: "No drafts", message: "Products you save as a draft wait here until you publish them." };
  if (view.tab === "out_of_stock") return { title: "Nothing is out of stock", message: "Published products that sold out show here." };
  return { title: "No products yet", message: "Add your first product. You can save it as a draft and publish it when it's ready." };
}
