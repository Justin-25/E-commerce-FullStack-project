import type { Page } from "@playwright/test";
import { categories, json } from "./fakeApi";

// Seller Center's products list for the end-to-end tests: GET /seller/products answered like the API does it
// (backend products.service.ts list(): one row per variant, tabs, search by name or SKU, a department includes its
// sub-categories, 20 a page; `counts` are for the whole store). Shapes from openapi.yaml (SellerProductList).

type Status = "active" | "draft" | "out_of_stock" | "inactive" | "removed";
export type FakeRow = {
  productId: string;
  variantId: string | null;
  title: string;
  variantName: string | null;
  sku: string | null;
  image: { url: string; alt: string | null } | null;
  priceCentavos: number | null;
  compareAtCentavos: number | null;
  stock: number | null;
  stockLeft: number | null;
  sold30d: number;
  status: Status;
  /** Not sent: the row's sub-category, for the category filter. */
  category: string;
};

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
const id = (n: number) => `0193b2c4-0000-7000-8000-${String(n).padStart(12, "0")}`;
const photo = (n: number) => ({ url: `https://res.cloudinary.com/e2e/image/upload/product-${n}.png`, alt: null });

/** Electronics with two sub-categories, so the filter has a department and its parts. */
export const productCategories = categories.map((c) =>
  c.slug === "electronics"
    ? {
        ...c,
        children: [
          { id: id(9001), slug: "headphones", name: "Headphones", productCount: 4, children: [] },
          { id: id(9002), slug: "speakers", name: "Speakers", productCount: 2, children: [] }
        ]
      }
    : c
);
const PARENT: Record<string, string> = { headphones: "electronics", speakers: "electronics" };

/** A row the way the API sends it, "9 left" worked out from the stock. */
export function row(n: number, more: Partial<FakeRow> & Pick<FakeRow, "title">): FakeRow {
  const stock = more.stock === undefined ? 20 : more.stock;
  return {
    productId: id(1000 + n),
    variantId: id(2000 + n),
    variantName: null,
    sku: `SC-ITEM-${n}`,
    image: photo(n),
    priceCentavos: 99_900,
    compareAtCentavos: null,
    stockLeft: stock !== null && stock > 0 && stock < 10 ? stock : null,
    sold30d: 0,
    status: "active",
    category: "home-kitchen",
    ...more,
    stock
  };
}

/** Figma's rows (newest product first), then 16 bottles (Home & Kitchen): 23 rows, so there's a second page. */
export function sampleRows(): FakeRow[] {
  const aura = { productId: id(1001), title: "AuraSound Pro Wireless Headphones", category: "headphones", priceCentavos: 749_900, image: photo(1) };
  const boom = { productId: id(1003), title: "Boom Mini Portable Speaker", category: "speakers", priceCentavos: 249_900, image: photo(3) };
  return [
    row(1, { ...aura, variantId: id(2001), variantName: "Black", sku: "SC-AURA-PRO-BLK", stock: 42, sold30d: 318 }),
    row(2, { ...aura, variantId: id(2002), variantName: "Sand", sku: "SC-AURA-PRO-SND", stock: 9, sold30d: 87 }),
    row(3, { ...boom, variantId: id(2003), variantName: "Blue", sku: "SC-BOOM-MINI-BLU", stock: 6, sold30d: 241 }),
    row(4, { ...boom, variantId: id(2004), variantName: "Coral", sku: "SC-BOOM-MINI-CRL", stock: 28, sold30d: 39 }),
    row(5, { title: "QuietWave Travel ANC Headphones", sku: "SC-QW-TRAVEL", priceCentavos: 599_900, stock: 0, sold30d: 56, status: "out_of_stock", category: "headphones" }),
    row(6, { title: "AuraSound Travel Bundle", variantId: null, sku: null, image: null, priceCentavos: null, stock: null, status: "draft", category: "headphones" }),
    row(7, { title: "AuraSound Ear Cushion Set", sku: "SC-AURA-CUSH", priceCentavos: 89_900, stock: 12, sold30d: 64, status: "inactive", category: "headphones" }),
    ...Array.from({ length: 16 }, (_, k) => row(8 + k, { title: `Hydra Steel Bottle ${k + 1}`, sold30d: k }))
  ];
}

const TAB: Record<Status, string> = { active: "active", draft: "drafts", out_of_stock: "out_of_stock", inactive: "hidden", removed: "hidden" };

export async function fakeProducts(page: Page, { rows = sampleRows(), fail = 0 }: { rows?: FakeRow[]; fail?: number } = {}) {
  const s = { rows, fail, requests: [] as URLSearchParams[] };
  await page.route("**/api/v1/categories", (r) => json(r, 200, { categories: productCategories }));
  await page.route("https://res.cloudinary.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  await page.route(
    (url) => url.pathname === "/api/v1/seller/products",
    (r) => {
      if (r.request().method() !== "GET") return r.fallback();
      const q = new URL(r.request().url()).searchParams;
      s.requests.push(q);
      if (s.fail > 0) {
        s.fail--;
        return json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again.", requestId: "e2e" } });
      }
      const tab = q.get("tab") ?? "all";
      const words = (q.get("q") ?? "").toLowerCase();
      const cats = q.getAll("category");
      const page = Number(q.get("page") ?? 1);
      const shown = s.rows.filter(
        (x) =>
          (tab === "all" || TAB[x.status] === tab) &&
          (!words || x.title.toLowerCase().includes(words) || (x.sku ?? "").toLowerCase().includes(words)) &&
          (!cats.length || cats.includes(x.category) || cats.includes(PARENT[x.category] ?? ""))
      );
      const n = (t: string) => s.rows.filter((x) => TAB[x.status] === t).length;
      return json(r, 200, {
        items: shown.slice((page - 1) * 20, page * 20).map((x) => {
          const sent: Partial<FakeRow> = { ...x };
          delete sent.category; // the fake's own field
          return sent;
        }),
        counts: { all: s.rows.length, active: n("active"), drafts: n("drafts"), out_of_stock: n("out_of_stock") },
        page,
        pageSize: 20,
        totalItems: shown.length,
        totalPages: Math.ceil(shown.length / 20)
      });
    }
  );
  return s;
}
