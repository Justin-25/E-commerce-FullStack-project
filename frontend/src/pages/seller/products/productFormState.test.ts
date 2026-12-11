import { describe, expect, it } from "vitest";
import {
  activeText,
  blankSpec,
  blankVariant,
  buildInput,
  checkForm,
  commonPrice,
  dropRow,
  errorsFromApi,
  formChanged,
  formFromProduct,
  kgInput,
  localInput,
  newForm,
  parseKg,
  parseLocal,
  parsePeso,
  parseWhole,
  pesoInput,
  savedText,
  savingsText,
  stockSummary,
  type ProductForm,
  type SellerProduct,
  type VariantRow
} from "./productFormState";

const NOW = new Date("2026-12-10T04:00:00.000Z");
const HOUR = 3_600_000;

function product(more: Partial<SellerProduct> = {}): SellerProduct {
  return {
    id: "p1",
    slug: "aurasound-pro",
    status: "active",
    version: 3,
    title: "AuraSound Pro Wireless Headphones",
    category: { slug: "headphones", name: "Headphones", parent: { slug: "electronics", name: "Electronics" } },
    description: "Fly, commute or focus in peace with adaptive noise cancelling.",
    variantLabel: "Color",
    variants: [
      { id: "v1", name: "Midnight Black", sku: "SC-AURA-PRO-BLK", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 42 },
      { id: "v2", name: "Sand", sku: "SC-AURA-PRO-SND", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 9 }
    ],
    dealEndsAt: new Date(NOW.getTime() + 48 * HOUR + 59_000).toISOString(), // with seconds the field can't show
    photos: [{ id: "ph1", url: "https://res.cloudinary.com/e2e/image/upload/a.png", alt: "Black, folded" }],
    specs: [{ label: "Battery life", value: "40 hours" }],
    weightGrams: 450,
    shipsFrom: "Manila, Metro Manila",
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

const row = (more: Partial<VariantRow>): VariantRow => ({ ...blankVariant(), ...more });
/** A form that publishes as it is. */
function ready(more: Partial<ProductForm> = {}): ProductForm {
  return {
    ...newForm(),
    title: "Hydra Steel Bottle",
    category: "drinkware",
    description: "Keeps drinks cold for 24 hours and hot for 12.",
    photos: [{ key: "k", id: null, publicId: "vendora/products/u1/a", url: "blob:x", alt: null }],
    variants: [row({ name: "Black", price: "899", stock: "20" })],
    ...more
  };
}

describe("money, weight and time fields", () => {
  it("shows centavos as a price and reads prices back in whole centavos", () => {
    expect(pesoInput(749_900)).toBe("7,499");
    expect(pesoInput(109_950)).toBe("1,099.50");
    expect(pesoInput(105)).toBe("1.05");
    expect(parsePeso("7,499")).toBe(749_900);
    expect(parsePeso("₱ 1,099.5")).toBe(109_950);
    expect(parsePeso("0.07")).toBe(7);
    expect(parsePeso("")).toBeNull();
    expect(parsePeso("7.499,00")).toBeNaN();
    expect(parsePeso("-5")).toBeNaN();
    expect(parsePeso("abc")).toBeNaN();
  });

  it("reads stock as a whole number", () => {
    expect(parseWhole("1,000")).toBe(1000);
    expect(parseWhole("-3")).toBe(-3);
    expect(parseWhole("")).toBeNull();
    expect(parseWhole("1.5")).toBeNaN();
  });

  it("turns kg into grams and back", () => {
    expect(parseKg("0.45")).toBe(450);
    expect(parseKg("1")).toBe(1000);
    expect(parseKg("0.001")).toBe(1);
    expect(parseKg("12.3456")).toBeNaN();
    expect(parseKg("")).toBeNull();
    expect(kgInput(450)).toBe("0.45");
    expect(kgInput(50_000)).toBe("50");
  });

  it("turns the deal end into this browser's local time and back to the same moment", () => {
    const at = new Date(2026, 11, 31, 23, 59); // Dec 31, 23:59 here
    expect(localInput(at)).toBe("2026-12-31T23:59");
    expect(parseLocal("2026-12-31T23:59")?.getTime()).toBe(at.getTime());
    expect(parseLocal("31/12/2026")).toBeNull();
  });
});

describe("the form from a product", () => {
  it("fills the fields as the API sent them; one compare-at price; a price that all variants share", () => {
    const f = formFromProduct(product());
    expect(f.variants.map((v) => [v.id, v.name, v.price, v.stock, v.sku, v.stockWas])).toEqual([
      ["v1", "Midnight Black", "7,499", "42", "SC-AURA-PRO-BLK", 42],
      ["v2", "Sand", "7,499", "9", "SC-AURA-PRO-SND", 9]
    ]);
    expect(f.price).toBe("7,499");
    expect(f.compareAt).toBe("9,999");
    expect(f.weight).toBe("0.45");
    expect(f.photos).toEqual([{ key: "ph1", id: "ph1", publicId: null, url: "https://res.cloudinary.com/e2e/image/upload/a.png", alt: "Black, folded" }]);
    expect(f.specs.map((s) => [s.label, s.value])).toEqual([["Battery life", "40 hours"]]);
  });

  it("leaves Price empty while the variants' prices differ, and gives a draft without variants an empty row", () => {
    const p = product();
    expect(formFromProduct({ ...p, variants: [p.variants[0]!, { ...p.variants[1]!, priceCentavos: 799_900 }] }).price).toBe("");
    const draft = formFromProduct({ ...p, status: "draft", variants: [], dealEndsAt: null, weightGrams: null });
    expect(draft.variants).toHaveLength(1);
    expect(draft.variants[0]!.id).toBeNull();
    expect(draft.weight).toBe("");
    expect(draft.dealEnds).toBe("");
    expect(commonPrice([])).toBeNull();
  });

  it("counts as changed once anything differs", () => {
    const base = formFromProduct(product());
    expect(formChanged({ ...base }, base)).toBe(false);
    expect(formChanged({ ...base, title: "AuraSound Pro 2" }, base)).toBe(true);
  });
});

describe("checks before saving", () => {
  it("Save draft needs only a title and a category", () => {
    expect(checkForm(newForm(), "draft", NOW)).toEqual({ title: "Enter the product title", category: "Choose a category" });
    expect(checkForm({ ...newForm(), title: "Hy", category: "drinkware" }, "draft", NOW)).toEqual({ title: "Use at least 3 characters" });
    expect(checkForm({ ...newForm(), title: "Hydra", category: "drinkware" }, "draft", NOW)).toEqual({});
  });

  it("Publish also needs a description, a photo and a variant", () => {
    expect(checkForm({ ...newForm(), title: "Hydra", category: "drinkware", description: "Too short" }, "publish", NOW)).toEqual({
      description: "Describe the product in at least 20 characters",
      photos: "Add at least one photo",
      variants: "Add at least one variant with a price and stock"
    });
    expect(checkForm(ready(), "publish", NOW)).toEqual({});
    expect(checkForm(ready(), "publish", NOW, 1)).toEqual({ photos: "Wait for the photos to finish uploading" });
  });

  it("checks every variant row someone typed in, in the API's words", () => {
    const f = ready({
      variants: [
        row({ name: "Black", price: "0.50", stock: "-1", sku: "bad sku" }),
        row({ name: "black", price: "abc", stock: "1.5", sku: "" }),
        row({ name: "Blue", price: "", stock: "" }),
        row({ name: "Red", price: "1,000,001", stock: "100001", sku: "sc-1" }),
        row({ name: "Green", price: "5", stock: "1", sku: "SC-1" }),
        blankVariant()
      ]
    });
    expect(checkForm(f, "draft", NOW)).toEqual({
      "variants.0.price": "Use at least ₱1",
      "variants.0.stock": "Stock can't be below 0",
      "variants.0.sku": "Use letters, numbers, dots, dashes or underscores",
      "variants.1.name": "Give each variant a different name",
      "variants.1.price": "Enter a price like 7,499",
      "variants.1.stock": "Use a whole number",
      "variants.2.price": "Enter the price",
      "variants.2.stock": "Enter the stock",
      "variants.3.price": "Use at most ₱1,000,000",
      "variants.3.stock": "Use at most 100,000",
      "variants.4.sku": "Give each variant a different SKU"
    });
  });

  it("checks the compare-at price, the deal end and the weight", () => {
    const inHours = (h: number) => localInput(new Date(NOW.getTime() + h * HOUR));
    expect(checkForm(ready({ compareAt: "899" }), "publish", NOW).compareAt).toBe("Make the compare-at price higher than the price");
    expect(checkForm(ready({ compareAt: "999", variants: [row({ name: "A", price: "899", stock: "1" }), row({ name: "B", price: "999", stock: "1" })] }), "publish", NOW).compareAt).toBe(
      "Make the compare-at price higher than every variant's price"
    );
    expect(checkForm(ready({ dealEnds: inHours(5) }), "publish", NOW).dealEnds).toBe("Add a compare-at price to run a deal");
    expect(checkForm(ready({ compareAt: "999", dealEnds: inHours(-1) }), "publish", NOW).dealEnds).toBe("Choose a time in the future");
    expect(checkForm(ready({ compareAt: "999", dealEnds: inHours(91 * 24) }), "publish", NOW).dealEnds).toBe("A deal can run for up to 90 days");
    expect(checkForm(ready({ compareAt: "999", dealEnds: inHours(5) }), "publish", NOW)).toEqual({});
    expect(checkForm(ready({ weight: "0" }), "publish", NOW).weight).toBe("Enter the weight in kg, like 0.45");
    expect(checkForm(ready({ weight: "50.001" }), "publish", NOW).weight).toBe("Use at most 50 kg");
  });

  it("checks specifications and skips empty rows", () => {
    const f = ready({ specs: [{ ...blankSpec(), label: "Size", value: "" }, blankSpec(), { ...blankSpec(), label: "size", value: "1 L" }, { ...blankSpec(), label: "", value: "Steel" }] });
    expect(checkForm(f, "publish", NOW)).toEqual({
      "specs.0.value": "Enter the value",
      "specs.2.label": "Use each label once",
      "specs.3.label": "Enter the label"
    });
  });
});

describe("the request", () => {
  it("sends trimmed fields, one compare-at price for every variant, and skips empty rows", () => {
    const f = ready({
      title: "  Hydra Steel Bottle ",
      compareAt: "1,299",
      weight: "0.5",
      variants: [blankVariant(), row({ name: " Black ", price: "899.50", stock: "20", sku: " sc-hyd-blk " }), row({ name: "Blue", price: "899", stock: "0" })],
      specs: [blankSpec(), { ...blankSpec(), label: "Size ", value: " 1 L" }]
    });
    const { body, sent } = buildInput(f, "publish", null);
    expect(body).toMatchObject({ intent: "publish", title: "Hydra Steel Bottle", weightGrams: 500, dealEndsAt: null, specs: [{ label: "Size", value: "1 L" }] });
    expect(body).not.toHaveProperty("version");
    expect(body.variants).toEqual([
      { name: "Black", sku: "SC-HYD-BLK", priceCentavos: 89_950, compareAtCentavos: 129_900, stock: 20 },
      { name: "Blue", sku: null, priceCentavos: 89_900, compareAtCentavos: 129_900, stock: 0 }
    ]);
    expect(body.photos).toEqual([{ publicId: "vendora/products/u1/a", alt: null }]);
    expect(sent).toEqual({ variants: [1, 2], specs: [1] });
  });

  it("edits send the version, each variant's id with the stock the form showed, and an untouched deal end exactly", () => {
    const p = product();
    const f = formFromProduct(p);
    f.variants[0] = { ...f.variants[0]!, stock: "50" };
    const { body } = buildInput(f, "publish", p);
    expect(body.version).toBe(3);
    expect(body.variants?.[0]).toMatchObject({ id: "v1", stockWas: 42, stock: 50 });
    expect(body.photos).toEqual([{ id: "ph1", alt: "Black, folded" }]);
    expect(body.dealEndsAt).toBe(p.dealEndsAt);
    // A deal end that was changed is sent as the moment picked (to the minute).
    const later = localInput(new Date(NOW.getTime() + 72 * HOUR));
    expect(buildInput({ ...f, dealEnds: later }, "publish", p).body.dealEndsAt).toBe(parseLocal(later)!.toISOString());
  });

  it("puts the API's messages on the form row they're about", () => {
    const { errors, other } = errorsFromApi(
      [
        { path: "variants.1.stock", message: "Only 3 left now (some sold while you were editing). Check the stock and save again." },
        { path: "variants.0.sku", message: "This SKU is already used in your store" },
        { path: "variants.0.compareAtCentavos", message: "Make the compare-at price higher than the price" },
        { path: "photos.2.publicId", message: "This photo is already used. Upload it again." },
        { path: "specs.0.label", message: "Use each label once" },
        { path: "dealEndsAt", message: "Choose a time in the future" },
        { path: "variants.0.stockWas", message: "Missing the stock you started from. Reload and try again." }
      ],
      { variants: [1, 2], specs: [3] }
    );
    expect(errors).toEqual({
      "variants.2.stock": "Only 3 left now (some sold while you were editing). Check the stock and save again.",
      "variants.1.sku": "This SKU is already used in your store",
      compareAt: "Make the compare-at price higher than the price",
      photos: "This photo is already used. Upload it again.",
      "specs.3.label": "Use each label once",
      dealEnds: "Choose a time in the future"
    });
    expect(other).toEqual(["Missing the stock you started from. Reload and try again."]);
  });

  it("moves messages up a row when a row above them is removed", () => {
    expect(dropRow({ title: "Enter the product title", "variants.0.name": "A", "variants.1.price": "B", "variants.2.stock": "C", "specs.1.label": "D" }, "variants", 1)).toEqual({
      title: "Enter the product title",
      "variants.0.name": "A",
      "variants.1.stock": "C",
      "specs.1.label": "D"
    });
  });
});

describe("words on the page", () => {
  it("adds up the stock, and works out the savings like the storefront", () => {
    expect(stockSummary(formFromProduct(product()))).toBe("51 across 2 variants");
    expect(stockSummary(ready())).toBe("20 in 1 variant");
    expect(stockSummary(newForm())).toBe("No variants yet");
    expect(savingsText(formFromProduct(product()))).toBe("Shoppers will see −25%");
    expect(savingsText(ready({ compareAt: "1,000", variants: [row({ name: "A", price: "750", stock: "1" }), row({ name: "B", price: "900", stock: "1" })] }))).toBe("Shoppers will see −10% to −25%");
    expect(savingsText(ready({ compareAt: "" }))).toBeNull();
    expect(savingsText(ready({ compareAt: "500" }))).toBeNull();
  });

  it("says what a save did", () => {
    const p = product();
    expect(savedText(p, "draft", false)).toBe("Draft saved. Shoppers can't see it until you publish it.");
    expect(savedText(p, "publish", true)).toBe("Changes saved.");
    expect(savedText(p, "publish", false)).toBe("Published. Shoppers can see it now.");
    expect(savedText({ ...p, visibleToShoppers: false }, "publish", false)).toBe("Published. Shoppers can see it once your store is approved.");
    expect(savedText({ ...p, active: false, visibleToShoppers: false }, "publish", false)).toBe("Published, but hidden: turn on Active to show it to shoppers.");
    expect(activeText(true, false)).toBe("Visible to shoppers after publish");
    expect(activeText(false, true)).toBe("Hidden from shoppers");
  });
});
