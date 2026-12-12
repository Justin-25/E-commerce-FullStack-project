import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";
import { fakeProducts } from "./fakeProducts";
import { fakeSeller, readyStore } from "./fakeSeller";

// F6b-1: Seller Center's products list (/seller/products, Figma "Seller Products — Desktop"; phones get a card per row,
// decided 2026-12-10). The fake list follows the API's rules (fakeProducts.ts).

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const tabs = (page: Page) => main(page).getByRole("navigation", { name: "Product status" });
const table = (page: Page) => main(page).getByRole("table", { name: /^Your products/ });
/**
 * The rows shown, as their names: the table's on desktops, the cards' on phones. Check it with expect.poll: the address
 * changes first, and the last list stays on screen (dimmed) until the new one is in.
 */
async function names(page: Page, isPhone: boolean): Promise<string[]> {
  if (isPhone) return main(page).locator("li.relative").getByRole("link").allInnerTexts();
  return table(page).locator("tbody tr td:first-child p:first-child").allInnerTexts();
}

test("the list: a row per variant with price, stock, sales and status, 20 a page", async ({ page }, info) => {
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeProducts(page);
  await page.goto("/seller/products");
  await expect(page).toHaveTitle("Products · Seller Center · Vendora");
  await expect(tabs(page).getByRole("link")).toHaveText(["All (23)", "Active (20)", "Drafts (1)", "Out of stock (1)"]);
  await expect(tabs(page).getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Add product" })).toHaveAttribute("href", "/seller/products/new");

  if (phone(info)) {
    await expect(table(page)).toBeHidden();
    const first = main(page).locator("li.relative").first();
    await expect(first).toContainText("AuraSound Pro Wireless Headphones · Black");
    await expect(first).toContainText("SKU SC-AURA-PRO-BLK");
    await expect(first).toContainText("₱7,499");
    await expect(first).toContainText("42 in stock");
    await expect(first).toContainText("Active");
    await expect(first.getByRole("link")).toHaveAttribute("href", "/seller/products/0193b2c4-0000-7000-8000-000000001001");
    await expect(main(page).locator("li.relative")).toHaveCount(20);
  } else {
    await expect(table(page).getByRole("columnheader")).toHaveText(["Product", "Price", "Stock", "Sold (30d)", "Status", "Edit"]);
    const rows = table(page).locator("tbody tr");
    await expect(rows).toHaveCount(20);
    await expect(rows.nth(0).getByRole("cell")).toHaveText(["AuraSound Pro Wireless Headphones · BlackSKU SC-AURA-PRO-BLK", "₱7,499", "42 in stock", "318", "Active", ""]);
    await expect(rows.nth(1).getByRole("cell")).toHaveText(["AuraSound Pro Wireless Headphones · SandSKU SC-AURA-PRO-SND", "₱7,499", "9 leftLow", "87", "Active", ""]);
    await expect(rows.nth(4).getByRole("cell")).toHaveText(["QuietWave Travel ANC HeadphonesSKU SC-QW-TRAVEL", "₱5,999", "0", "56", "Out of stock", ""]);
    // A draft without variants yet: no price, stock or sales.
    await expect(rows.nth(5).getByRole("cell")).toHaveText(["AuraSound Travel Bundle", "—", "—", "—", "Draft", ""]);
    await expect(rows.nth(6).getByRole("cell").nth(4)).toHaveText("Hidden");
    await expect(table(page).getByRole("link", { name: "Edit AuraSound Pro Wireless Headphones · Sand" })).toHaveAttribute("href", "/seller/products/0193b2c4-0000-7000-8000-000000001001");
  }
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();
  await expectNoSeriousA11yProblems(page, "products list");

  // Page 2: its own address.
  const pages = main(page).getByRole("navigation", { name: "Product pages" });
  await expect(pages.getByText("Previous")).toHaveAttribute("aria-disabled", "true");
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/seller\/products\?page=2$/);
  await expect(main(page).getByText("Showing 21–23 of 23")).toBeVisible();
  await expect.poll(() => names(page, phone(info))).toEqual(["Hydra Steel Bottle 14", "Hydra Steel Bottle 15", "Hydra Steel Bottle 16"]);
  await expect(pages.getByText("Next")).toHaveAttribute("aria-disabled", "true");
  expect(s.requests.at(-1)?.toString()).toBe("tab=all&page=2");
});

test("tabs, search and category are in the address: Back, reload and Clear filters work", async ({ page }, info) => {
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeProducts(page);
  await page.goto("/seller/products");
  await tabs(page).getByRole("link", { name: /^Drafts/ }).click();
  await expect(page).toHaveURL(/\?tab=drafts$/);
  await expect.poll(() => names(page, phone(info))).toEqual(["AuraSound Travel Bundle"]);

  // A search inside the tab finds nothing: say so, and offer to clear it.
  const search = main(page).getByRole("searchbox", { name: "Search your products" });
  await search.fill("boom");
  await search.press("Enter");
  await expect(page).toHaveURL(/\?tab=drafts&q=boom$/);
  await expect(main(page).getByRole("heading", { name: "No products match “boom”" })).toBeVisible();
  await expect(main(page).getByRole("status")).toHaveText("0 products found");
  await main(page).getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/seller\/products$/);
  await expect(search).toHaveValue("");

  // By SKU, across the store; a reload keeps it.
  await search.fill("sc-boom");
  await search.press("Enter");
  await expect(page).toHaveURL(/\?q=sc-boom$/);
  await expect.poll(() => names(page, phone(info))).toEqual(["Boom Mini Portable Speaker · Blue", "Boom Mini Portable Speaker · Coral"]);
  await page.reload();
  await expect(search).toHaveValue("sc-boom");
  await expect.poll(() => names(page, phone(info))).toHaveLength(2);
  await page.goBack();
  await expect(page).toHaveURL(/\/seller\/products$/);
  await expect(search).toHaveValue("");

  // A department includes its sub-categories; a sub-category only itself.
  const category = main(page).getByRole("combobox", { name: "Category" });
  await expect(category.locator("optgroup")).toHaveCount(4);
  await category.selectOption("speakers");
  await expect(page).toHaveURL(/\?category=speakers$/);
  await expect.poll(() => names(page, phone(info))).toEqual(["Boom Mini Portable Speaker · Blue", "Boom Mini Portable Speaker · Coral"]);
  expect(s.requests.at(-1)?.getAll("category")).toEqual(["speakers"]);
  await category.selectOption("electronics");
  await expect(main(page).getByText("Showing 1–7 of 7")).toBeVisible();
  await category.selectOption("");
  await expect(page).toHaveURL(/\/seller\/products$/);
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();

  // The top bar's search (desktops) lands here too.
  if (!phone(info)) {
    const top = page.getByRole("banner").getByRole("searchbox", { name: "Search orders, products" });
    await top.fill("Cushion");
    await top.press("Enter");
    await expect(page).toHaveURL(/\/seller\/products\?q=Cushion$/);
    await expect.poll(() => names(page, false)).toEqual(["AuraSound Ear Cushion Set"]);
    await expect(search).toHaveValue("Cushion");
  }
});

test("no products yet, a failed load, and a store that can't sell yet", async ({ page }) => {
  await fakeApi(page, { signedInAs: "SELLER" });
  await page.goto("/seller/products");
  await expect(main(page).getByRole("heading", { name: "No products yet" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Add your first product" })).toHaveAttribute("href", "/seller/products/new");
  await expect(main(page).getByText(/^Showing/)).toHaveCount(0);

  // Offline (the first try and both quiet retries fail): Try again.
  const s = await fakeProducts(page, { fail: 3 });
  await page.reload();
  await expect(main(page).getByText("We couldn't load your products")).toBeVisible();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();
  expect(s.fail).toBe(0);

  // Under review: products can be added, shoppers can't see them yet.
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "PENDING", submittedAt: "2026-12-10T03:00:00.000Z" }) });
  await fakeProducts(page);
  await page.goto("/seller/products");
  await expect(main(page).getByText("Your products go live once your store is approved")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add product" })).toBeVisible();

  // Suspended: the list can be read, nothing added.
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "SUSPENDED", suspension: { at: null, reason: null, until: null } }) });
  await fakeProducts(page);
  await page.goto("/seller/products");
  await expect(main(page).getByText("Your store is suspended")).toBeVisible();
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add product" })).toHaveCount(0);
});

test("layout: Add product in the top bar after the search on desktops, beside the title on phones", async ({ page }, info) => {
  await fakeApi(page, { signedInAs: "SELLER" });
  await fakeProducts(page);
  await page.goto("/seller/products");
  const add = page.getByRole("link", { name: "Add product" });
  await expect(add).toHaveCount(1);
  if (phone(info)) {
    await expect(main(page).getByRole("link", { name: "Add product" })).toBeVisible();
    const title = (await main(page).getByRole("heading", { level: 1, name: "Products" }).boundingBox())!;
    const button = (await add.boundingBox())!;
    expect(Math.abs(title.y + title.height / 2 - (button.y + button.height / 2))).toBeLessThan(4); // on the title's line
    expect(button.x).toBeGreaterThan(title.x + 100);
  } else {
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("link", { name: "Add product" })).toBeVisible();
    const search = (await bar.getByRole("searchbox").boundingBox())!;
    const button = (await add.boundingBox())!;
    expect(button.x).toBeGreaterThan(search.x + search.width);
  }
});
