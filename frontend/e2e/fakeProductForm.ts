import type { Page, Route } from "@playwright/test";
import type { components } from "../src/api/schema";
import { json } from "./fakeApi";
import { productCategories } from "./fakeProducts";
import { err } from "./fakeSeller";

// Add / Edit product for the end-to-end tests: POST /seller/products and GET/PUT/DELETE /seller/products/{id}, a fake
// server that keeps state and follows the API's rules (backend products.service.ts create/update/remove): the version
// check (409 stale), stock changes applied as a difference (409 stock_changed), a published product can't go back to
// draft, only never-sold products can be deleted, removed ones can't change, made-up SKUs. Shapes from openapi.yaml.

export type FakeProduct = components["schemas"]["SellerProduct"];
type Input = components["schemas"]["SellerProductInput"];

let ids = 0;
const uuid = () => `0193b2c4-0000-7000-8000-${String(5000 + ++ids).padStart(12, "0")}`;
const NOW = "2026-12-10T03:00:00.000Z";
export const PRODUCT_ID = "0193b2c4-0000-7000-8000-000000001001";
const photoUrl = (name: string) => `https://res.cloudinary.com/e2e/image/upload/${name}.png`;

/** Figma's product: AuraSound Pro in three colors, ₱7,499 (₱9,999 crossed out), 3 photos, sold before (can't be deleted). */
export function auraSound(more: Partial<FakeProduct> = {}): FakeProduct {
  const v = (n: number) => `0193b2c4-0000-7000-8000-00000000200${n}`;
  return {
    id: PRODUCT_ID,
    slug: "aurasound-pro-wireless-headphones",
    status: "active",
    version: 4,
    title: "AuraSound Pro Wireless Headphones",
    category: { slug: "headphones", name: "Headphones", parent: { slug: "electronics", name: "Electronics" } },
    description: "Fly, commute or focus in peace. AuraSound Pro blocks out engine hum and office chatter with adaptive noise cancelling.",
    variantLabel: "Color",
    variants: [
      { id: v(1), name: "Midnight Black", sku: "SC-AURA-PRO-BLK", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 42 },
      { id: v(2), name: "Sand", sku: "SC-AURA-PRO-SND", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 9 },
      { id: v(3), name: "Silver", sku: "SC-AURA-PRO-SLV", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 0 }
    ],
    dealEndsAt: null,
    photos: [1, 2, 3].map((n) => ({ id: `0193b2c4-0000-7000-8000-00000000300${n}`, url: photoUrl(`aura-${n}`), alt: null })),
    specs: [
      { label: "Battery life", value: "40 hours (32 with ANC on)" },
      { label: "Bluetooth", value: "5.3, connects to 2 devices" }
    ],
    weightGrams: 450,
    shipsFrom: "Quezon City",
    active: true,
    expressAvailable: true,
    lowStockAlert: true,
    visibleToShoppers: true,
    removal: null,
    canDelete: false,
    publishedAt: "2026-11-01T00:00:00.000Z",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...more
  };
}

type Field = { path: string; message: string };
const invalid = (r: Route, fields: Field[]) => json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields }));
const conflict = (r: Route, reason: string, message: string, fields?: Field[]) => json(r, 409, err("CONFLICT", message, { details: { reason }, ...(fields ? { fields } : {}) }));

/** The API's leafCategory(): a department with sub-categories can't be chosen. */
function categoryOf(slug: string): FakeProduct["category"] | string {
  for (const c of productCategories) {
    if (c.slug === slug) return c.children.length ? "Choose a more specific category, like Electronics › Headphones" : { slug: c.slug, name: c.name, parent: null };
    const sub = c.children.find((s) => s.slug === slug);
    if (sub) return { slug: sub.slug, name: sub.name, parent: { slug: c.slug, name: c.name } };
  }
  return "Choose a category";
}

/** "AuraSound Pro…" → "AURA-PRO-E2E7": 4 letters of the first two words (the API adds 6 random characters; the fake counts). */
const madeUpSku = (title: string) => [...title.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).slice(0, 2).map((w) => w.slice(0, 4)), `E2E${++ids}`].join("-");

export async function fakeProductForm(page: Page, { products = [] as FakeProduct[], approved = true } = {}) {
  const s = {
    products: new Map(products.map((p) => [p.id, structuredClone(p)])),
    /** Every change sent: method, and the body. */
    sent: [] as { method: string; body: Input | null }[],
    gets: 0
  };
  /** Units sold while the seller is editing: the stock drops, the version doesn't (orders don't edit the product). */
  const sell = (variantId: string, units: number) => {
    for (const p of s.products.values()) for (const v of p.variants) if (v.id === variantId) v.stock -= units;
  };
  /** Someone saves the product in another tab. */
  const editElsewhere = (id: string, title: string) => {
    const p = s.products.get(id)!;
    p.title = title;
    p.version += 1;
  };

  /** The schema's and service's checks the form can't do itself (or that the tests want to see from the API). */
  function problems(b: Input, creating: boolean, own: FakeProduct | null): Field[] {
    const fields: Field[] = [];
    const category = categoryOf(b.category);
    if (typeof category === "string") fields.push({ path: "category", message: category });
    if (b.intent === "publish") {
      if ((b.description ?? "").length < 20) fields.push({ path: "description", message: "Describe the product in at least 20 characters" });
      if (!b.photos?.length) fields.push({ path: "photos", message: "Add at least one photo" });
      if (!b.variants?.length) fields.push({ path: "variants", message: "Add at least one variant with a price and stock" });
    }
    (b.variants ?? []).forEach((v, i) => {
      if (creating && v.id) fields.push({ path: `variants.${i}.id`, message: "Unknown variant" });
      const taken = [...s.products.values()].some((p) => p.id !== own?.id && p.variants.some((x) => x.sku === v.sku?.toUpperCase()));
      if (v.sku && (taken || v.sku.toUpperCase() === "SC-TAKEN")) fields.push({ path: `variants.${i}.sku`, message: "This SKU is already used in your store" });
    });
    return fields;
  }

  function apply(b: Input, p: FakeProduct, stockNow: Map<string, number>) {
    const category = categoryOf(b.category) as FakeProduct["category"];
    const compare = (b.variants ?? []).some((v) => v.compareAtCentavos);
    p.title = b.title;
    p.category = category;
    p.description = b.description ?? "";
    p.variantLabel = b.variantLabel ?? "Color";
    p.variants = (b.variants ?? []).map((v) => ({
      id: v.id ?? uuid(),
      name: v.name,
      sku: v.sku?.toUpperCase() ?? madeUpSku(b.title),
      priceCentavos: v.priceCentavos,
      compareAtCentavos: v.compareAtCentavos ?? null,
      stock: v.id ? (stockNow.get(v.id) ?? 0) + (v.stock - (v.stockWas ?? v.stock)) : v.stock
    }));
    const kept = new Map(p.photos.map((ph) => [ph.id, ph]));
    p.photos = (b.photos ?? []).map((ph) => (ph.id ? { ...kept.get(ph.id)!, alt: ph.alt ?? null } : { id: uuid(), url: photoUrl(ph.publicId ?? "new"), alt: ph.alt ?? null }));
    p.specs = b.specs ?? [];
    p.dealEndsAt = compare ? (b.dealEndsAt ?? null) : null;
    p.weightGrams = b.weightGrams ?? null;
    p.active = b.active ?? true;
    p.expressAvailable = b.expressAvailable ?? true;
    p.lowStockAlert = b.lowStockAlert ?? true;
    p.status = b.intent === "draft" ? "draft" : p.active ? "active" : "inactive";
    if (p.status !== "draft") p.publishedAt ??= NOW;
    p.visibleToShoppers = p.status === "active" && approved && p.variants.length > 0;
    p.updatedAt = NOW;
  }

  await page.route(
    (url) => url.pathname === "/api/v1/seller/products",
    (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      const b = r.request().postDataJSON() as Input;
      s.sent.push({ method: "POST", body: b });
      const fields = problems(b, true, null);
      if (fields.length) return invalid(r, fields);
      const p = auraSound({ id: uuid(), slug: "new-product", version: 1, photos: [], publishedAt: null, createdAt: NOW, canDelete: true });
      apply(b, p, new Map());
      s.products.set(p.id, p);
      return json(r, 201, { product: p });
    }
  );

  await page.route(
    (url) => /^\/api\/v1\/seller\/products\/[^/]+$/.test(url.pathname),
    (r) => {
      const method = r.request().method();
      const id = new URL(r.request().url()).pathname.split("/").pop()!;
      const p = s.products.get(id);
      if (method === "GET") s.gets++;
      else s.sent.push({ method, body: method === "PUT" ? (r.request().postDataJSON() as Input) : null });
      if (!p) return json(r, 404, err("NOT_FOUND", "This product doesn't exist."));
      if (method === "GET") return json(r, 200, { product: p });

      if (method === "DELETE") {
        if (!p.canDelete) return conflict(r, "has_orders", "This product has orders, so it can't be deleted. Turn off Active to hide it from shoppers.");
        s.products.delete(id);
        return json(r, 200, { id, deleted: true });
      }

      // PUT, in the service's order: published → draft, version, removed, fields, stock.
      const b = r.request().postDataJSON() as Input;
      if (b.intent === "draft" && p.status !== "draft") return conflict(r, "already_published", "A published product can't go back to being a draft. Turn off Active to hide it from shoppers.");
      if (b.version !== p.version) return conflict(r, "stale", "This product was changed in another tab or by someone else. Reload to see the latest version, then make your changes again.");
      if (p.status === "removed") return json(r, 403, err("FORBIDDEN", "Vendora removed this product, so it can't be changed.", { details: { reason: "removed_by_vendora" } }));
      const fields = problems(b, false, p);
      if (fields.length) return invalid(r, fields);
      const stockNow = new Map(p.variants.map((v) => [v.id, v.stock]));
      for (const [i, v] of (b.variants ?? []).entries()) {
        if (!v.id) continue;
        const now = stockNow.get(v.id) ?? 0;
        if (now + (v.stock - (v.stockWas ?? v.stock)) < 0) {
          return conflict(r, "stock_changed", "Stock changed while you were editing.", [
            { path: `variants.${i}.stock`, message: `Only ${now} left now (some sold while you were editing). Check the stock and save again.` }
          ]);
        }
      }
      apply(b, p, stockNow);
      p.version += 1;
      return json(r, 200, { product: p });
    }
  );

  return { s, sell, editElsewhere };
}
