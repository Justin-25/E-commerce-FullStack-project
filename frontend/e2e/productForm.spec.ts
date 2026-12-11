import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { auraSound, fakeProductForm, PRODUCT_ID } from "./fakeProductForm";
import { fakeProducts } from "./fakeProducts";
import { doc, fakeSeller, file, readyStore, type FakeStore } from "./fakeSeller";

// F6b-2: Add / Edit product (/seller/products/new, /seller/products/:id; Figma "Add Product — Desktop", phones decided
// 2026-12-10: the tables become a card per row, Save draft / Publish stay at the bottom). The fake server follows the
// API's rules (fakeProductForm.ts); uploads go to the fake Cloudinary (fakeSeller.ts).

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => main(page).getByRole("region", { name });
const field = (page: Page, label: string) => main(page).getByLabel(label, { exact: true });
/** Save draft / Publish / Save changes: in the top bar on desktops, in the bar at the bottom on phones. */
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** The line at the top of the form that says what a save did. */
const saveNote = (page: Page) => main(page).locator(":scope > [role=status]");
const addPhotos = (page: Page) => region(page, "Photos").getByRole("button", { name: "Add photos" });
async function choose(page: Page, opener: Locator, files: ReturnType<typeof file>[]) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), opener.click()]);
  await chooser.setFiles(files);
}

const SAND = "0193b2c4-0000-7000-8000-000000002002";
const photoId = (n: number) => `0193b2c4-0000-7000-8000-00000000300${n}`;
const openStore = (more: Partial<FakeStore> = {}) =>
  readyStore({
    status: "APPROVED",
    submittedAt: "2026-12-08T03:00:00.000Z",
    approvedAt: "2026-12-09T03:00:00.000Z",
    documents: [doc("GOV_ID", "jpg", 1_258_291, "VERIFIED"), doc("DTI_CERT", "pdf", 860_000, "VERIFIED")],
    ...more
  });

test("Add product: Save draft needs only a title and a category, then the product has its own page", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  const { s } = await fakeProductForm(page);
  await page.goto("/seller/products");
  await page.getByRole("link", { name: "Add product" }).click();
  await expect(page).toHaveURL(/\/seller\/products\/new$/);
  await expect(page).toHaveTitle("Add product · Seller Center · Vendora");
  for (const name of ["Basic information", "Photos", "Variants", "Specifications", "Status", "Pricing", "Inventory", "Shipping"]) await expect(region(page, name)).toBeVisible();
  await expect(field(page, "Category").locator("option")).toHaveText(["Choose a category", "Electronics › Headphones", "Electronics › Speakers", "Fashion", "Home & Kitchen", "Beauty"]);
  await expect(field(page, "Variants differ by")).toHaveValue("Color");
  await expect(field(page, "Total stock")).toHaveValue("No variants yet");
  await expect(field(page, "Ships from")).toHaveValue("Quezon City");
  await expect(field(page, "Ships from")).not.toBeEditable();
  await expect(region(page, "Photos")).toContainText("0 of 8");
  await expect(page.getByRole("switch", { name: "Active" })).toHaveAttribute("aria-checked", "true");
  await expect(region(page, "Status")).toContainText("Visible to shoppers after publish");
  await expect(field(page, "Low-stock alert")).toBeChecked();
  await expect(field(page, "Offer Express delivery (+₱129)")).toBeChecked();
  await expect(region(page, "Status").getByRole("button", { name: "Delete product" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "add product");

  // Nothing filled in: the two things a draft needs, next to their fields, and the cursor on the first.
  await button(page, "Save draft").click();
  await expect(field(page, "Product title")).toBeFocused();
  await expect(field(page, "Product title")).toHaveAccessibleDescription("Enter the product title");
  await expect(field(page, "Category")).toHaveAccessibleDescription("Choose a category");
  expect(s.sent).toHaveLength(0);

  await field(page, "Product title").fill("Hydra Steel Bottle");
  await expect(field(page, "Product title")).not.toHaveAttribute("aria-invalid");
  await field(page, "Category").selectOption({ label: "Home & Kitchen" });
  await button(page, "Save draft").click();
  await expect(page).toHaveURL(/\/seller\/products\/0193b2c4-0000-7000-8000-\d{12}$/);
  await expect(page).toHaveTitle("Edit product · Seller Center · Vendora");
  await expect(saveNote(page)).toHaveText("Draft saved. Shoppers can't see it until you publish it.");
  // The empty variant row isn't sent.
  expect(s.sent).toEqual([
    {
      method: "POST",
      body: {
        intent: "draft",
        title: "Hydra Steel Bottle",
        category: "home-kitchen",
        description: "",
        variantLabel: "Color",
        variants: [],
        photos: [],
        specs: [],
        dealEndsAt: null,
        weightGrams: null,
        active: true,
        expressAvailable: true,
        lowStockAlert: true
      }
    }
  ]);
  await expect(region(page, "Status").getByText("Draft", { exact: true })).toBeVisible();
  await expect(button(page, "Publish")).toBeVisible();
  await expect(region(page, "Status").getByRole("button", { name: "Delete product" })).toBeVisible();

  // Nothing changed since: nothing is sent.
  await button(page, "Save draft").click();
  await expect(saveNote(page)).toHaveText("No changes to save.");
  expect(s.sent).toHaveLength(1);
  // The empty form was replaced by the product's page: Back goes to the list.
  await page.goBack();
  await expect(page).toHaveURL(/\/seller\/products$/);
});

test("Publish: checks everything, uploads photos at once, and sends the whole form", async ({ page }, info) => {
  const { s: seller } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  const { s } = await fakeProductForm(page);
  await page.goto("/seller/products/new");
  if (phone(info)) {
    // The buttons stay at the bottom of the screen.
    const box = await button(page, "Publish").boundingBox();
    expect(box!.y + box!.height).toBeGreaterThan(page.viewportSize()!.height - 64);
  }

  await button(page, "Publish").click();
  await expect(field(page, "Product title")).toBeFocused();
  await expect(field(page, "Description")).toHaveAccessibleDescription("Describe the product in at least 20 characters");
  await expect(addPhotos(page)).toHaveAccessibleDescription("Add at least one photo");
  await expect(region(page, "Variants").getByRole("button", { name: "Add variant" })).toHaveAccessibleDescription("Add at least one variant with a price and stock");

  await field(page, "Product title").fill("AuraSound Pro Wireless Headphones");
  await field(page, "Category").selectOption({ label: "Electronics › Headphones" });
  await field(page, "Description").fill("Fly, commute or focus in peace with adaptive noise cancelling.");

  // Photos upload when chosen; a wrong file is turned away without using an upload.
  await choose(page, addPhotos(page), [file("front.jpg", "image/jpeg")]);
  await expect(region(page, "Photos").getByRole("img", { name: "Photo 1 (cover)" })).toBeVisible();
  await choose(page, addPhotos(page), [file("side.png", "image/png"), file("box.gif", "image/gif")]);
  await expect(region(page, "Photos").getByRole("img", { name: "Photo 2" })).toBeVisible();
  await expect(region(page, "Photos").getByRole("alert")).toHaveText("box.gif: Choose a JPG, PNG or WebP file.");
  await expect(region(page, "Photos")).toContainText("2 of 8");
  expect(seller.uploads.map((u) => u.filename)).toEqual(["front.jpg", "side.png"]);
  await region(page, "Photos").getByRole("button", { name: "Make cover (photo 2)" }).click();
  await expect(region(page, "Photos").getByRole("status")).toHaveText("Photo 2 is now the cover.");
  await expect(region(page, "Photos").getByRole("button", { name: "Move photo 1 right" })).toBeFocused();

  // Price fills every variant; a new row starts with it.
  await field(page, "Price").fill("7,499");
  await expect(field(page, "Price of variant 1")).toHaveValue("7,499");
  await field(page, "Color of variant 1").fill("Midnight Black");
  await field(page, "Stock of Midnight Black").fill("42");
  await region(page, "Variants").getByRole("button", { name: "Add variant" }).click();
  await expect(field(page, "Color of variant 2")).toBeFocused();
  await expect(field(page, "Price of variant 2")).toHaveValue("7,499");
  await field(page, "Color of variant 2").fill("Sand");
  await field(page, "Stock of Sand").fill("9");
  await field(page, "SKU of Sand").fill("sc-taken");
  await expect(field(page, "Total stock")).toHaveValue("51 across 2 variants");
  await field(page, "Compare-at price (optional)").fill("7,000");
  await field(page, "Package weight in kg").fill("0.45");
  await region(page, "Specifications").getByRole("button", { name: "Add specification" }).click();
  await field(page, "Label of specification 1").fill("Battery life");
  await field(page, "Value of Battery life").fill("40 hours");

  // The form's own check, then one only the API can make (a SKU used by another product), each at its field.
  await button(page, "Publish").click();
  await expect(field(page, "Compare-at price (optional)")).toBeFocused();
  await expect(field(page, "Compare-at price (optional)")).toHaveAccessibleDescription("Make the compare-at price higher than the price");
  expect(s.sent).toHaveLength(0);
  await field(page, "Compare-at price (optional)").fill("9,999");
  await expect(field(page, "Compare-at price (optional)")).toHaveAccessibleDescription("Shoppers will see −25%");
  await button(page, "Publish").click();
  await expect(field(page, "SKU of Sand")).toBeFocused();
  await expect(field(page, "SKU of Sand")).toHaveAccessibleDescription("This SKU is already used in your store");
  await field(page, "SKU of Sand").fill("sc-aura-snd");

  await button(page, "Publish").click();
  await expect(saveNote(page)).toHaveText("Published. Shoppers can see it now.");
  expect(s.sent.at(-1)).toEqual({
    method: "POST",
    body: {
      intent: "publish",
      title: "AuraSound Pro Wireless Headphones",
      category: "headphones",
      description: "Fly, commute or focus in peace with adaptive noise cancelling.",
      variantLabel: "Color",
      variants: [
        { name: "Midnight Black", sku: null, priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 42 },
        { name: "Sand", sku: "SC-AURA-SND", priceCentavos: 749_900, compareAtCentavos: 999_900, stock: 9 }
      ],
      photos: [
        { publicId: "vendora/products/u1/e2e2", alt: null },
        { publicId: "vendora/products/u1/e2e1", alt: null }
      ],
      specs: [{ label: "Battery life", value: "40 hours" }],
      dealEndsAt: null,
      weightGrams: 450,
      active: true,
      expressAvailable: true,
      lowStockAlert: true
    }
  });
  // Now it's published: only Save changes; the empty SKU was made up.
  await expect(button(page, "Save changes")).toBeVisible();
  await expect(button(page, "Save draft")).toHaveCount(0);
  await expect(field(page, "SKU of Midnight Black")).toHaveValue(/^AURA-PRO-E2E\d+$/);
  await expect(field(page, "SKU of Sand")).toHaveValue("SC-AURA-SND");
  await expect(region(page, "Status")).toContainText("Visible to shoppers");
  await expectNoSeriousA11yProblems(page, "published product");
});

test("Edit: the product as saved; Save changes sends the version, each stock as a change and the deal end as it was", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  const dealEndsAt = new Date(Date.now() + 2 * 86_400_000 + 30_000).toISOString();
  const { s } = await fakeProductForm(page, { products: [auraSound({ dealEndsAt })] });
  await page.goto(`/seller/products/${PRODUCT_ID}`);
  await expect(page).toHaveTitle("Edit product · Seller Center · Vendora");
  await expect(field(page, "Product title")).toHaveValue("AuraSound Pro Wireless Headphones");
  await expect(field(page, "Category").locator("option:checked")).toHaveText("Electronics › Headphones");
  await expect(field(page, "Stock of Sand")).toHaveValue("9");
  await expect(field(page, "SKU of Silver")).toHaveValue("SC-AURA-PRO-SLV");
  await expect(field(page, "Price")).toHaveValue("7,499");
  await expect(field(page, "Compare-at price (optional)")).toHaveValue("9,999");
  await expect(field(page, "Compare-at price (optional)")).toHaveAccessibleDescription("Shoppers will see −25%");
  await expect(field(page, "Deal ends (optional)")).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  await expect(field(page, "Total stock")).toHaveValue("51 across 3 variants");
  await expect(field(page, "Package weight in kg")).toHaveValue("0.45");
  await expect(region(page, "Photos")).toContainText("3 of 8");
  await expect(region(page, "Status")).toContainText("Visible to shoppers");
  await expect(region(page, "Status")).toContainText("This product has orders, so it can't be deleted.");
  await expect(button(page, "Save draft")).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "edit product");

  await button(page, "Save changes").click();
  await expect(saveNote(page)).toHaveText("No changes to save.");
  expect(s.sent).toHaveLength(0);

  await field(page, "Stock of Sand").fill("20");
  await region(page, "Specifications").getByRole("button", { name: "Remove Bluetooth" }).click();
  await expect(region(page, "Specifications").getByRole("status")).toHaveText("Bluetooth removed.");
  await region(page, "Photos").getByRole("button", { name: "Move photo 3 left" }).click();
  await expect(region(page, "Photos").getByRole("button", { name: "Move photo 2 left" })).toBeFocused();
  await page.getByRole("switch", { name: "Active" }).click();
  await expect(region(page, "Status")).toContainText("Hidden from shoppers");
  await button(page, "Save changes").click();
  await expect(saveNote(page)).toHaveText("Changes saved.");
  const body = s.sent[0]!.body!;
  expect(body).toMatchObject({ intent: "publish", version: 4, dealEndsAt, active: false, specs: [{ label: "Battery life", value: "40 hours (32 with ANC on)" }] });
  expect(body.variants!.map((v) => [v.name, v.stockWas, v.stock, v.compareAtCentavos])).toEqual([
    ["Midnight Black", 42, 42, 999_900],
    ["Sand", 9, 20, 999_900],
    ["Silver", 0, 0, 999_900]
  ]);
  expect(body.photos).toEqual([1, 3, 2].map((n) => ({ id: photoId(n), alt: null })));
  await expect(region(page, "Status").getByText("Hidden", { exact: true })).toBeVisible();

  // The next save sends the version the API answered with.
  await field(page, "Stock of Sand").fill("21");
  await button(page, "Save changes").click();
  await expect(saveNote(page)).toHaveText("Changes saved.");
  expect(s.sent[1]!.body).toMatchObject({ version: 5 });
});

test("changes made meanwhile: units sold show next to the stock; an edit elsewhere asks to reload", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  const { s, sell, editElsewhere } = await fakeProductForm(page, { products: [auraSound()] });
  await page.goto(`/seller/products/${PRODUCT_ID}`);
  await expect(field(page, "Stock of Sand")).toHaveValue("9");
  const loads = s.gets;

  // 7 sell while the seller takes the stock from 9 down to 1: only 2 are left, so −8 can't be applied.
  sell(SAND, 7);
  await field(page, "Stock of Sand").fill("1");
  await button(page, "Save changes").click();
  await expect(field(page, "Stock of Sand")).toBeFocused();
  await expect(field(page, "Stock of Sand")).toHaveAccessibleDescription("Only 2 left now (some sold while you were editing). Check the stock and save again.");
  // The form fetched the stock now, so saving 1 again means "1 left".
  await expect.poll(() => s.gets).toBeGreaterThan(loads);
  await button(page, "Save changes").click();
  await expect(saveNote(page)).toHaveText("Changes saved.");
  expect(s.sent.at(-1)!.body!.variants![1]).toMatchObject({ id: SAND, stockWas: 2, stock: 1 });
  await expect(field(page, "Stock of Sand")).toHaveValue("1");

  // Saved in another tab meanwhile: the shared Modal offers to reload.
  editElsewhere(PRODUCT_ID, "AuraSound Pro (edited in another tab)");
  await field(page, "Product title").fill("AuraSound Pro 2");
  await button(page, "Save changes").click();
  const dialog = page.getByRole("dialog", { name: "This product was changed elsewhere" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Reload" }).click();
  await expect(dialog).toBeHidden();
  await expect(field(page, "Product title")).toHaveValue("AuraSound Pro (edited in another tab)");
  await expect(saveNote(page)).toHaveText("");
});

test("unsaved changes ask before leaving; Delete product asks first, then the list says it's gone", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  const { s } = await fakeProductForm(page, { products: [auraSound({ status: "draft", canDelete: true, publishedAt: null, visibleToShoppers: false })] });
  await page.goto("/seller/products");
  await main(page)
    .getByRole("link", { name: /AuraSound Pro Wireless Headphones · Black$/ })
    .click();
  await expect(field(page, "Product title")).toHaveValue("AuraSound Pro Wireless Headphones");
  await field(page, "Product title").fill("AuraSound Pro Travel");

  await page.goBack();
  const leave = page.getByRole("dialog", { name: "Leave without saving?" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Keep editing" }).click();
  await expect(leave).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/seller/products/${PRODUCT_ID}$`));
  await expect(field(page, "Product title")).toHaveValue("AuraSound Pro Travel");

  await region(page, "Status").getByRole("button", { name: "Delete product" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this product?" });
  await expect(dialog).toContainText("“AuraSound Pro Wireless Headphones” and its photos will be deleted. This can't be undone.");
  await dialog.getByRole("button", { name: "Delete product" }).click();
  await expect(page).toHaveURL(/\/seller\/products$/);
  await expect(main(page).getByRole("status").filter({ hasText: "was deleted" })).toHaveText("“AuraSound Pro Wireless Headphones” was deleted.");
  await expect(leave).toBeHidden();
  expect(s.sent).toEqual([{ method: "DELETE", body: null }]);
});

test("read-only: a product Vendora removed, and a suspended store", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore({ status: "SUSPENDED" }) });
  await fakeProducts(page);
  const removedId = "0193b2c4-0000-7000-8000-000000001009";
  await fakeProductForm(page, {
    products: [auraSound(), auraSound({ id: removedId, status: "removed", visibleToShoppers: false, removal: { at: "2026-12-05T00:00:00.000Z", reason: "Counterfeit brand" } })]
  });

  // Add product while suspended: why not, and the way back.
  await page.goto("/seller/products/new");
  await expect(main(page).getByText("Your store is suspended")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Back to products" })).toHaveAttribute("href", "/seller/products");
  await expect(field(page, "Product title")).toHaveCount(0);

  await page.goto(`/seller/products/${PRODUCT_ID}`);
  await expect(field(page, "Product title")).toBeDisabled();
  await expect(field(page, "Stock of Sand")).toBeDisabled();
  await expect(page.getByRole("switch", { name: "Active" })).toBeDisabled();
  for (const name of ["Save changes", "Add variant", "Add photos", "Add specification", "Delete product", "Remove Sand"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);

  await page.goto(`/seller/products/${removedId}`);
  await expect(main(page).getByText("Vendora removed this product")).toBeVisible();
  await expect(main(page)).toContainText("Reason: Counterfeit brand");
  await expect(region(page, "Status").getByText("Removed", { exact: true })).toBeVisible();
  await expect(field(page, "Description")).toBeDisabled();
  await expectNoSeriousA11yProblems(page, "removed product");
});

test("a photo still uploading has to finish before saving", async ({ page }) => {
  const { s: seller, finishUploads } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  seller.holdUploads = true;
  await fakeProducts(page);
  const { s } = await fakeProductForm(page);
  await page.goto("/seller/products/new");
  await field(page, "Product title").fill("Hydra Steel Bottle");
  await field(page, "Category").selectOption({ label: "Home & Kitchen" });
  await choose(page, addPhotos(page), [file("front.jpg", "image/jpeg")]);
  await expect(region(page, "Photos").getByText("Uploading…")).toBeVisible();
  await expect(region(page, "Photos")).toContainText("1 of 8");

  await button(page, "Save draft").click();
  await expect(addPhotos(page)).toBeFocused();
  await expect(addPhotos(page)).toHaveAccessibleDescription("Wait for the photos to finish uploading");
  expect(s.sent).toHaveLength(0);

  finishUploads();
  await expect(region(page, "Photos").getByRole("img", { name: "Photo 1 (cover)" })).toBeVisible();
  await expect(addPhotos(page)).not.toHaveAccessibleDescription(/Wait/);
  await button(page, "Save draft").click();
  await expect(saveNote(page)).toHaveText("Draft saved. Shoppers can't see it until you publish it.");
  expect(s.sent[0]!.body!.photos).toEqual([{ publicId: "vendora/products/u1/e2e1", alt: null }]);
});

test("a product that isn't in the store says so", async ({ page }) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await fakeProducts(page);
  await fakeProductForm(page);
  await page.goto("/seller/products/0193b2c4-0000-7000-8000-000000009999");
  await expect(main(page).getByRole("heading", { name: "This product isn't in your store" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Back to products" })).toHaveAttribute("href", "/seller/products");
});
