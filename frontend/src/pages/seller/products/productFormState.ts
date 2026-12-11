import type { components } from "@/api/schema";

/**
 * The Add / Edit product form (F6b-2): what the fields hold, the API's own checks in the API's own words (backend
 * products.schemas.ts and products.service.ts), and turning the form into the request and the API's answer back into
 * the form. Pure functions, so they're unit-tested without a browser.
 */
export type SellerProduct = components["schemas"]["SellerProduct"];
export type ProductInput = components["schemas"]["SellerProductInput"];
export type Intent = ProductInput["intent"];

/** The API's limits (backend products.schemas.ts). */
export const MAX_PHOTOS = 8;
export const MAX_VARIANTS = 30;
export const MAX_SPECS = 30;
export const MIN_DESCRIPTION = 20;
export const MAX_DESCRIPTION = 5000;
export const LOW_STOCK = 10;
export const MAX_DEAL_DAYS = 90;
const MAX_STOCK = 100_000;
const MIN_PRICE = 100; // ₱1
const MAX_PRICE = 100_000_000; // ₱1,000,000
const MAX_WEIGHT_GRAMS = 50_000; // 50 kg
const DAY_MS = 86_400_000;

// ---- fields ----

/** A row of the Variants table. Fields hold what was typed; `stockWas` is the stock the form was loaded with. */
export type VariantRow = { key: string; id: string | null; name: string; price: string; stock: string; sku: string; stockWas: number | null };
/** A photo already on the product (`id`), or one just uploaded (`publicId`, shown from this device until saved). */
export type PhotoItem = { key: string; id: string | null; publicId: string | null; url: string; alt: string | null };
export type SpecRow = { key: string; label: string; value: string };

export type ProductForm = {
  title: string;
  /** A sub-category's slug ("headphones" for Electronics › Headphones). */
  category: string;
  description: string;
  /** "Variants differ by": the first column's name. */
  variantLabel: string;
  variants: VariantRow[];
  photos: PhotoItem[];
  specs: SpecRow[];
  /** Pricing's "Price": typing in it fills every variant; it's empty while the variants' prices differ. */
  price: string;
  /** One compare-at price for every variant (decided 2026-12-10). */
  compareAt: string;
  /** <input type="datetime-local">: "2026-12-31T23:59" in this browser's time zone. */
  dealEnds: string;
  /** Package weight in kg. */
  weight: string;
  active: boolean;
  expressAvailable: boolean;
  lowStockAlert: boolean;
};

let keys = 0;
/** A React key for a new row (rows from the API use their id). */
export const newKey = () => `new-${++keys}`;
export const blankVariant = (price = ""): VariantRow => ({ key: newKey(), id: null, name: "", price, stock: "", sku: "", stockWas: null });
export const blankSpec = (): SpecRow => ({ key: newKey(), label: "", value: "" });

/** Add product: one empty variant row to start from (an untouched empty row isn't sent). */
export function newForm(): ProductForm {
  return {
    title: "",
    category: "",
    description: "",
    variantLabel: "Color",
    variants: [blankVariant()],
    photos: [],
    specs: [],
    price: "",
    compareAt: "",
    dealEnds: "",
    weight: "",
    active: true,
    expressAvailable: true,
    lowStockAlert: true
  };
}

/** Edit product: the form as the API sent the product. */
export function formFromProduct(p: SellerProduct): ProductForm {
  const variants: VariantRow[] = p.variants.map((v) => ({ key: v.id, id: v.id, name: v.name, price: pesoInput(v.priceCentavos), stock: String(v.stock), sku: v.sku, stockWas: v.stock }));
  const compareAt = p.variants.find((v) => v.compareAtCentavos !== null)?.compareAtCentavos ?? null;
  return {
    title: p.title,
    category: p.category.slug,
    description: p.description,
    variantLabel: p.variantLabel,
    variants: variants.length ? variants : [blankVariant()],
    photos: p.photos.map((ph) => ({ key: ph.id, id: ph.id, publicId: null, url: ph.url, alt: ph.alt })),
    specs: p.specs.map((s) => ({ key: newKey(), label: s.label, value: s.value })),
    price: commonPrice(variants) ?? "",
    compareAt: compareAt === null ? "" : pesoInput(compareAt),
    dealEnds: p.dealEndsAt ? localInput(p.dealEndsAt) : "",
    weight: p.weightGrams === null ? "" : kgInput(p.weightGrams),
    active: p.active,
    expressAvailable: p.expressAvailable,
    lowStockAlert: p.lowStockAlert
  };
}

/** The price every variant has (as typed), or null when they differ or there are none. */
export function commonPrice(rows: VariantRow[]): string | null {
  const first = rows[0]?.price.trim();
  return first !== undefined && rows.every((r) => r.price.trim() === first) ? first : null;
}

/** A row nobody typed in (not one from the API): it isn't sent, and isn't checked. */
export const isBlankVariant = (r: VariantRow) => r.id === null && !r.name.trim() && !r.price.trim() && !r.stock.trim() && !r.sku.trim();
const isBlankSpec = (s: SpecRow) => !s.label.trim() && !s.value.trim();

/** Unsaved changes (or photos still uploading): leaving asks first. */
export const formChanged = (form: ProductForm, base: ProductForm) => JSON.stringify(form) !== JSON.stringify(base);

// ---- what's typed ↔ what the API counts in ----

const grouped = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });
/** 749900 → "7,499"; 109950 → "1,099.50" (a price field's text; the ₱ sits in front of the field). */
export function pesoInput(centavos: number): string {
  const cents = centavos % 100;
  const whole = grouped.format(Math.floor(centavos / 100));
  return cents ? `${whole}.${String(cents).padStart(2, "0")}` : whole;
}

/** "7,499", "₱7,499.50" or "7499.5" → centavos; "" → null; anything else → NaN. Whole centavos, never a float. */
export function parsePeso(text: string): number | null {
  const t = text.replace(/[₱,\s]/g, "");
  if (!t) return null;
  const m = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(t);
  if (!m) return NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** "42" or "1,000" → 42 / 1000; "-3" → -3; "" → null; "1.5" or "abc" → NaN. */
export function parseWhole(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!t) return null;
  return /^-?\d{1,9}$/.test(t) ? Number(t) : NaN;
}

/** 450 → "0.45"; 1000 → "1". */
export const kgInput = (grams: number) => String(grams / 1000);

/** "0.45" → 450 grams; "" → null; anything else → NaN. */
export function parseKg(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,5})(?:\.(\d{0,3}))?$/.exec(t);
  if (!m) return NaN;
  return Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A time → "2026-12-31T23:59" in this browser's time zone (what <input type="datetime-local"> holds). */
export function localInput(at: string | Date): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "2026-12-31T23:59" (this browser's time zone) → the moment, or null when it isn't a time. */
export function parseLocal(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(text)) return null;
  const d = new Date(text); // a date and time without an offset is local time
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The deal end picker's limits: from now to 90 days ahead. */
export const dealLimits = (now: Date) => ({ min: localInput(now), max: localInput(new Date(now.getTime() + MAX_DEAL_DAYS * DAY_MS)) });

// ---- checks (the API's rules and words) ----

/** Field → message. Fields: title, category, …, "variants.2.price", "specs.0.label", compareAt, dealEnds, weight. */
export type Errors = Partial<Record<string, string>>;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const LINE_BREAKS = /[\n\r\t]/;

/** One-line text: required, within limits, no invisible characters (backend `text()`). */
function line(value: string, missing: string, max: number, min = 1): string | undefined {
  const v = value.trim();
  if (!v) return missing;
  if (v.length < min) return `Use at least ${min} characters`;
  if (v.length > max) return `Use ${max} characters or fewer`;
  if (CONTROL_CHARS.test(v) || LINE_BREAKS.test(v)) return "Remove special characters";
  return undefined;
}

function priceProblem(text: string, missing: string, example: string): string | undefined {
  const c = parsePeso(text);
  if (c === null) return missing;
  if (Number.isNaN(c)) return `Enter a price like ${example}`;
  if (c < MIN_PRICE) return "Use at least ₱1";
  if (c > MAX_PRICE) return "Use at most ₱1,000,000";
  return undefined;
}

function stockProblem(text: string): string | undefined {
  const n = parseWhole(text);
  if (n === null) return "Enter the stock";
  if (Number.isNaN(n)) return "Use a whole number";
  if (n < 0) return "Stock can't be below 0";
  if (n > MAX_STOCK) return "Use at most 100,000";
  return undefined;
}

/** The second and later copies of a value get `message` (the API marks the same rows). */
function duplicates(errors: Errors, values: [string, string][], message: string) {
  const seen = new Set<string>();
  for (const [field, value] of values) {
    if (!value) continue;
    if (seen.has(value)) errors[field] ??= message;
    seen.add(value);
  }
}

/**
 * Save draft needs a title and a category (and whatever else is filled in has to be right: the API checks it too).
 * Publish also needs a 20-character description, a photo and a variant. `uploading` = photos not finished yet.
 */
export function checkForm(f: ProductForm, intent: Intent, now: Date, uploading = 0): Errors {
  const e: Errors = {};
  e.title = line(f.title, "Enter the product title", 200, 3);
  if (!f.category) e.category = "Choose a category";

  const description = f.description.trim();
  if (description.length > MAX_DESCRIPTION) e.description = "Use 5,000 characters or fewer";
  else if (CONTROL_CHARS.test(description)) e.description = "Remove special characters";
  else if (intent === "publish" && description.length < MIN_DESCRIPTION) e.description = `Describe the product in at least ${MIN_DESCRIPTION} characters`;

  if (uploading > 0) e.photos = "Wait for the photos to finish uploading";
  else if (intent === "publish" && f.photos.length === 0) e.photos = "Add at least one photo";

  e.variantLabel = line(f.variantLabel, "Enter what your variants differ by, like Color", 30);
  const rows = f.variants.map((r, i) => ({ r, i })).filter(({ r }) => !isBlankVariant(r));
  if (intent === "publish" && rows.length === 0) e.variants = "Add at least one variant with a price and stock";
  for (const { r, i } of rows) {
    e[`variants.${i}.name`] = line(r.name, "Enter the variant name", 100);
    e[`variants.${i}.price`] = priceProblem(r.price, "Enter the price", "7,499");
    e[`variants.${i}.stock`] = stockProblem(r.stock);
    const sku = r.sku.trim().toUpperCase();
    if (sku && !/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(sku)) e[`variants.${i}.sku`] = "Use letters, numbers, dots, dashes or underscores";
  }
  duplicates(e, rows.map(({ r, i }) => [`variants.${i}.name`, r.name.trim().toLowerCase()]), "Give each variant a different name");
  duplicates(e, rows.map(({ r, i }) => [`variants.${i}.sku`, r.sku.trim().toUpperCase()]), "Give each variant a different SKU");

  const specs = f.specs.map((s, i) => ({ s, i })).filter(({ s }) => !isBlankSpec(s));
  for (const { s, i } of specs) {
    e[`specs.${i}.label`] = line(s.label, "Enter the label", 40);
    e[`specs.${i}.value`] = line(s.value, "Enter the value", 200);
  }
  duplicates(e, specs.map(({ s, i }) => [`specs.${i}.label`, s.label.trim().toLowerCase()]), "Use each label once");

  if (f.compareAt.trim()) {
    e.compareAt = priceProblem(f.compareAt, "Enter the compare-at price", "9,999");
    const compare = parsePeso(f.compareAt);
    const prices = rows.map(({ r }) => parsePeso(r.price)).filter((p): p is number => p !== null && !Number.isNaN(p));
    if (!e.compareAt && compare !== null && prices.some((p) => compare <= p)) {
      e.compareAt = new Set(prices).size > 1 ? "Make the compare-at price higher than every variant's price" : "Make the compare-at price higher than the price";
    }
  }

  if (f.dealEnds) {
    const ends = parseLocal(f.dealEnds);
    if (!ends) e.dealEnds = "Choose when the deal ends";
    else if (!f.compareAt.trim()) e.dealEnds = "Add a compare-at price to run a deal";
    else if (ends.getTime() <= now.getTime()) e.dealEnds = "Choose a time in the future";
    else if (ends.getTime() > now.getTime() + MAX_DEAL_DAYS * DAY_MS) e.dealEnds = `A deal can run for up to ${MAX_DEAL_DAYS} days`;
  }

  const grams = parseKg(f.weight);
  if (grams !== null && (Number.isNaN(grams) || grams < 1)) e.weight = "Enter the weight in kg, like 0.45";
  else if (grams !== null && grams > MAX_WEIGHT_GRAMS) e.weight = "Use at most 50 kg";

  return Object.fromEntries(Object.entries(e).filter(([, m]) => m)) as Errors;
}

/** Row `i` of the variants or specifications was removed: its messages go, the ones below move up a row. */
export function dropRow(errors: Errors, list: "variants" | "specs", i: number): Errors {
  const out: Errors = {};
  for (const [field, message] of Object.entries(errors)) {
    const m = new RegExp(`^${list}\\.(\\d+)\\.(.+)$`).exec(field);
    const n = Number(m?.[1]);
    if (!m) out[field] = message;
    else if (n !== i) out[n > i ? `${list}.${n - 1}.${m[2]}` : field] = message;
  }
  return out;
}

/** The fields in the order they're on the page, to put the cursor in the first one with a problem. */
export function fieldOrder(f: ProductForm): string[] {
  return [
    "title",
    "category",
    "description",
    "photos",
    "variantLabel",
    "variants",
    ...f.variants.flatMap((_, i) => ["name", "price", "stock", "sku"].map((k) => `variants.${i}.${k}`)),
    ...f.specs.flatMap((_, i) => [`specs.${i}.label`, `specs.${i}.value`]),
    "price",
    "compareAt",
    "dealEnds",
    "weight"
  ];
}

// ---- the request, and the API's answer back on the form ----

/** Which form row each sent row came from (empty rows aren't sent), to put the API's messages on the right row. */
export type SentRows = { variants: number[]; specs: number[] };

/**
 * The request for Save draft / Publish / Save changes. Existing variants send their id and the stock the form showed
 * (the API applies the change as a difference, so sales meanwhile still count). A deal end that wasn't touched is
 * sent exactly as it came (the field only shows minutes).
 */
export function buildInput(f: ProductForm, intent: Intent, was: SellerProduct | null): { body: ProductInput; sent: SentRows } {
  const variants = f.variants.map((r, i) => ({ r, i })).filter(({ r }) => !isBlankVariant(r));
  const specs = f.specs.map((s, i) => ({ s, i })).filter(({ s }) => !isBlankSpec(s));
  const compareAt = parsePeso(f.compareAt);
  const dealEndsAt = !f.dealEnds ? null : was?.dealEndsAt && localInput(was.dealEndsAt) === f.dealEnds ? was.dealEndsAt : (parseLocal(f.dealEnds)?.toISOString() ?? null);
  const body: ProductInput = {
    intent,
    ...(was ? { version: was.version } : {}),
    title: f.title.trim(),
    category: f.category,
    description: f.description.trim(),
    variantLabel: f.variantLabel.trim(),
    variants: variants.map(({ r }) => ({
      ...(r.id ? { id: r.id, stockWas: r.stockWas ?? 0 } : {}),
      name: r.name.trim(),
      sku: r.sku.trim().toUpperCase() || null,
      priceCentavos: parsePeso(r.price) ?? 0,
      compareAtCentavos: compareAt,
      stock: parseWhole(r.stock) ?? 0
    })),
    photos: f.photos.map((p) => (p.id ? { id: p.id, alt: p.alt } : { publicId: p.publicId ?? "", alt: p.alt })),
    specs: specs.map(({ s }) => ({ label: s.label.trim(), value: s.value.trim() })),
    dealEndsAt,
    weightGrams: parseKg(f.weight),
    active: f.active,
    expressAvailable: f.expressAvailable,
    lowStockAlert: f.lowStockAlert
  };
  return { body, sent: { variants: variants.map(({ i }) => i), specs: specs.map(({ i }) => i) } };
}

const VARIANT_FIELD: Record<string, string> = { name: "name", sku: "sku", priceCentavos: "price", stock: "stock" };
const TOP_FIELD: Record<string, string> = {
  title: "title",
  category: "category",
  description: "description",
  variantLabel: "variantLabel",
  variants: "variants",
  photos: "photos",
  dealEndsAt: "dealEnds",
  weightGrams: "weight"
};

/** The API's field messages placed on the form's fields; the ones without a field come back as `other`. */
export function errorsFromApi(fields: { path: string; message: string }[], sent: SentRows): { errors: Errors; other: string[] } {
  const errors: Errors = {};
  const other: string[] = [];
  for (const { path, message } of fields) {
    const variant = /^variants\.(\d+)\.(\w+)$/.exec(path);
    const spec = /^specs\.(\d+)\.(label|value)$/.exec(path);
    const row = (list: number[], n: string | undefined) => list[Number(n)];
    let field: string | undefined;
    if (variant && variant[2] === "compareAtCentavos") field = "compareAt";
    else if (variant && VARIANT_FIELD[variant[2] ?? ""] && row(sent.variants, variant[1]) !== undefined) field = `variants.${row(sent.variants, variant[1])}.${VARIANT_FIELD[variant[2] ?? ""]}`;
    else if (spec && row(sent.specs, spec[1]) !== undefined) field = `specs.${row(sent.specs, spec[1])}.${spec[2]}`;
    else if (/^photos(\.|$)/.test(path)) field = "photos";
    else field = TOP_FIELD[path];
    if (field) errors[field] ??= message;
    else other.push(message);
  }
  return { errors, other };
}

// ---- words on the page ----

/** "51 across 3 variants" (the rows with a stock typed in). */
export function stockSummary(f: ProductForm): string {
  const rows = f.variants.filter((r) => !isBlankVariant(r));
  if (!rows.length) return "No variants yet";
  const total = rows.reduce((sum, r) => {
    const n = parseWhole(r.stock);
    return n !== null && n > 0 ? sum + n : sum;
  }, 0);
  return `${total.toLocaleString("en-PH")} ${rows.length === 1 ? "in 1 variant" : `across ${rows.length} variants`}`;
}

/** "Shoppers will see −25%" (or "−12% to −25%" when the variants' prices differ), rounded like the storefront. */
export function savingsText(f: ProductForm): string | null {
  const compare = parsePeso(f.compareAt);
  if (compare === null || Number.isNaN(compare)) return null;
  const percents = f.variants
    .filter((r) => !isBlankVariant(r))
    .map((r) => parsePeso(r.price))
    .filter((p): p is number => p !== null && !Number.isNaN(p) && p >= MIN_PRICE && p < compare)
    .map((p) => Math.round(((compare - p) / compare) * 100));
  if (!percents.length) return null;
  const low = Math.min(...percents);
  const high = Math.max(...percents);
  return low === high ? `Shoppers will see −${high}%` : `Shoppers will see −${low}% to −${high}%`;
}

/** What happened after a save, for the line at the top of the form. */
export function savedText(p: SellerProduct, intent: Intent, wasPublished: boolean): string {
  if (intent === "draft") return "Draft saved. Shoppers can't see it until you publish it.";
  if (wasPublished) return "Changes saved.";
  if (!p.active) return "Published, but hidden: turn on Active to show it to shoppers.";
  return p.visibleToShoppers ? "Published. Shoppers can see it now." : "Published. Shoppers can see it once your store is approved.";
}

/** The Active toggle's note. */
export function activeText(active: boolean, published: boolean): string {
  if (!active) return published ? "Hidden from shoppers" : "Stays hidden after publish";
  return published ? "Visible to shoppers" : "Visible to shoppers after publish";
}

/** A product that left draft can't go back (409 already_published): it only gets "Save changes". */
export const isPublished = (p: SellerProduct | null) => p !== null && p.status !== "draft";
