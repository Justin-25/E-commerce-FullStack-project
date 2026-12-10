import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { draftStore, fakeSeller, file, readyStore } from "./fakeSeller";

// F6a-1: "Open your store" (/seller/onboarding, Figma "Seller Onboarding — Desktop"; phone layout and steps 1, 3 and 4
// built from it). The fake server follows the API's rules (fakeSeller.ts); uploads go to a fake Cloudinary, under the
// production Content-Security-Policy (vite preview sends vercel.json's headers).

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const field = (page: Page, label: string) => main(page).getByLabel(label, { exact: true });
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
/** One document's row ("Government ID", "DTI certificate"…). */
const docRow = (page: Page, title: string) => main(page).getByRole("group", { name: new RegExp(`^${title}`) });
const logoGroup = (page: Page) => main(page).getByRole("group", { name: "Logo (optional)" });
/** Clicks a button that opens the file picker and chooses `files` there, like a person would. */
async function choose(page: Page, opener: Locator, files: ReturnType<typeof file>) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), opener.click()]);
  await chooser.setFiles(files);
}
/** Anything the Content-Security-Policy blocked (an upload to Cloudinary would be). */
function cspProblems(page: Page) {
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text());
  });
  return blocked;
}
const confirmWithPassword = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();
};

test("two-step verification comes first: set it up, and you're brought back to your store", async ({ page }) => {
  const { s } = await fakeSeller(page, { twoFactorEnabled: false });
  await page.goto("/seller/onboarding");
  await expect(page).toHaveTitle("Open your store · Vendora");
  await expect(h1(page)).toHaveText("Turn on two-step verification first");
  await expectNoSeriousA11yProblems(page, "two-step first");
  await main(page).getByRole("link", { name: "Set up two-step verification" }).click();

  await expect(page).toHaveURL(/\/account\/security\/two-step\?next=%2Fseller%2Fonboarding$/);
  await expect(main(page).getByRole("link", { name: "Open your store" })).toHaveAttribute("href", "/seller/onboarding");
  await button(page, "Continue").click(); // "Confirm it's you first"
  await confirmWithPassword(page);
  await page.getByLabel("6-digit code from the app").fill("482917");
  await button(page, "Turn on two-step verification").click();
  await page.getByLabel("I saved my backup codes").check();
  await button(page, "Done").click();

  await expect(page).toHaveURL(/\/seller\/onboarding$/);
  await expect(h1(page)).toHaveText("Tell buyers about your store");
  expect(s.twoFactor).toBe(true);
});

test("store details: problems show next to their fields, a taken name, and a logo that waits for the first save", async ({ page }, info) => {
  const blocked = cspProblems(page);
  const { s } = await fakeSeller(page);
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("Tell buyers about your store");
  await expect(main(page).getByText("Step 1 of 4", { exact: true })).toBeVisible();

  // Nothing filled in: each problem next to its field, the first one focused, nothing sent.
  await button(page, "Continue to verification").click();
  await expect(field(page, "Store name")).toBeFocused();
  await expect(field(page, "Store name")).toHaveAccessibleDescription("Enter your store name");
  await expect(field(page, "What does your store sell?")).toHaveAccessibleDescription("Choose what your store sells");
  await expect(field(page, "Ships from")).toHaveAccessibleDescription("Enter the city you ship from");
  expect(s.writes).toEqual([]);

  // A logo that isn't a picture is turned away at once; a picture waits (the store doesn't exist yet), shown from this device.
  const logo = logoGroup(page);
  await choose(page, logo.getByRole("button", { name: "Upload logo" }), file("logo.pdf", "application/pdf"));
  await expect(logo).toHaveAccessibleDescription("Choose a JPG, PNG or WebP file.");
  await choose(page, logo.getByRole("button", { name: "Upload logo" }), file("soundcraft.png", "image/png", 40_000));
  await expect(logo.getByRole("img", { name: "Your store logo" })).toHaveAttribute("src", /^blob:/);
  await expect(logo).toHaveAccessibleDescription("JPG, PNG or WebP · max 5 MB · a square picture works best");
  expect(s.writes).toEqual([]);

  // A taken name: the API's answer, next to the name.
  await field(page, "Store name").fill("Taken Store");
  await field(page, "What does your store sell?").selectOption("Electronics");
  await field(page, "Description (optional)").fill("Speakers, earbuds and turntables.");
  await expect(field(page, "Description (optional)")).toHaveAccessibleDescription("33 / 1,000");
  await field(page, "Ships from").fill("Quezon City");
  await button(page, "Continue to verification").click();
  await expect(field(page, "Store name")).toHaveAccessibleDescription("This store name is taken. Please choose another.");
  await expect(field(page, "Store name")).toBeFocused();
  await expectNoSeriousA11yProblems(page, "store details with a problem");

  // Saved: the store exists, then the logo goes to Cloudinary and to the store.
  await field(page, "Store name").fill("SoundCraft Audio");
  await button(page, "Continue to verification").click();
  await expect(page).toHaveURL(/\/seller\/onboarding\?step=verification$/);
  await expect(h1(page)).toHaveText("Verify your business");
  await expect(h1(page)).toBeFocused();
  expect(s.writes).toEqual(["PUT /api/v1/seller/store", "PUT /api/v1/seller/store", "POST /api/v1/seller/uploads", "POST cloudinary", "PUT /api/v1/seller/store/logo"]);
  expect(s.bodies["PUT /api/v1/seller/store"]?.[1]).toEqual({ name: "SoundCraft Audio", category: "electronics", description: "Speakers, earbuds and turntables.", shipsFrom: "Quezon City" });
  expect(s.uploads).toEqual([{ publicId: "vendora/store-logos/u1/e2e1", filename: "soundcraft.png", bytes: 40_000 }]);

  // Back on step 1: the logo now comes from Cloudinary, and is changed or removed at once.
  if (phone(info)) await button(page, "Back").click();
  else await page.getByRole("navigation", { name: "Steps to open your store" }).getByRole("link", { name: /^Store details/ }).click();
  await expect(h1(page)).toHaveText("Tell buyers about your store");
  await expect(logo.getByRole("img", { name: "Your store logo" })).toHaveAttribute("src", "https://res.cloudinary.com/e2e/image/upload/vendora/store-logos/u1/e2e1.png");
  await logo.getByRole("button", { name: "Remove" }).click();
  await expect(logo.getByRole("img", { name: "Your store logo" })).toHaveCount(0);
  await expect(logo.getByRole("button", { name: "Upload logo" })).toBeVisible();
  expect(s.writes.at(-1)).toBe("DELETE /api/v1/seller/store/logo");
  // No changes: Continue saves nothing.
  await button(page, "Continue to verification").click();
  await expect(h1(page)).toHaveText("Verify your business");
  expect(s.writes.filter((w) => w === "PUT /api/v1/seller/store")).toHaveLength(2);
  expect(blocked).toEqual([]);
});

test("business verification: a row per document, uploads straight to Cloudinary, problems on their own row", async ({ page }) => {
  const blocked = cspProblems(page);
  const { s } = await fakeSeller(page, { store: draftStore() });
  await page.goto("/seller/onboarding"); // the first step that isn't done
  await expect(h1(page)).toHaveText("Verify your business");
  await expect(main(page).getByText("Step 2 of 4", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("group", { name: /^(Government ID|DTI certificate|SEC certificate|BIR Form 2303)/ })).toHaveCount(2);

  // A registered business also needs its DTI or SEC certificate.
  await main(page).getByRole("radio", { name: /^Registered business/ }).check();
  for (const title of ["Government ID", "DTI certificate", "SEC certificate", "BIR Form 2303"]) await expect(docRow(page, title)).toBeVisible();

  // Nothing filled in: the problems, the first focused, nothing sent.
  await button(page, "Continue to payouts").click();
  await expect(field(page, "Registered business name")).toBeFocused();
  await expect(field(page, "Registered business name")).toHaveAccessibleDescription("Enter the registered business name");
  await expect(field(page, "DTI / SEC registration no.")).toHaveAccessibleDescription("Enter the DTI or SEC registration number");
  await expect(field(page, "TIN (Taxpayer Identification Number)")).toHaveAccessibleDescription("Enter your TIN");
  await expect(main(page).getByText("Upload a government ID", { exact: true })).toBeVisible();
  expect(s.writes).toEqual([]);

  const gov = docRow(page, "Government ID");
  // Too big: turned away before asking for an upload ticket.
  await choose(page, gov.getByRole("button", { name: "Choose file" }), file("id.jpg", "image/jpeg", 11 * 1024 * 1024));
  await expect(gov.getByRole("alert")).toHaveText("This file is 11 MB. The limit is 10 MB.");
  expect(s.writes).toEqual([]);
  // The API's limit of 30 an hour, then Cloudinary refusing: each said on the row.
  s.tickets = "rate_limited";
  await choose(page, gov.getByRole("button", { name: "Choose file" }), file("id.jpg", "image/jpeg"));
  await expect(gov.getByRole("alert")).toHaveText("Too many uploads in the last hour. Please try again later.");
  s.tickets = "ok";
  s.cloudinary = "fail";
  await choose(page, gov.getByRole("button", { name: "Choose file" }), file("id.jpg", "image/jpeg"));
  await expect(gov.getByRole("alert")).toHaveText("We couldn't upload this file. Try again, or choose a different file.");
  s.cloudinary = "ok";

  // Uploaded: the file's name and size; then the DTI certificate.
  await choose(page, gov.getByRole("button", { name: "Choose file" }), file("drivers-license-front.jpg", "image/jpeg", 1_258_291));
  await expect(gov.getByRole("listitem")).toHaveText(["drivers-license-front.jpg1.2 MB"]);
  await expect(gov.getByRole("alert")).toHaveCount(0);
  await expect(gov.getByRole("button", { name: "Add another" })).toBeVisible();
  const dti = docRow(page, "DTI certificate");
  await choose(page, dti.getByRole("button", { name: "Choose file" }), file("dti-certificate.pdf", "application/pdf", 860_000));
  await expect(dti.getByRole("listitem")).toHaveText(["dti-certificate.pdf840 KB"]);
  await expect(main(page).getByText("Upload a government ID", { exact: true })).toBeHidden();
  // Removed, then added again.
  await gov.getByRole("button", { name: "Remove drivers-license-front.jpg" }).click();
  await expect(gov.getByRole("listitem")).toHaveCount(0);
  await choose(page, gov.getByRole("button", { name: "Choose file" }), file("drivers-license-front.jpg", "image/jpeg", 1_258_291));
  await expect(gov.getByRole("listitem")).toHaveCount(1);
  expect((s.bodies["POST /api/v1/seller/store/documents"] ?? []).map((b) => b.type)).toEqual(["GOV_ID", "DTI_CERT", "GOV_ID"]);
  expect(s.uploads.map((u) => [u.filename, u.bytes])).toEqual([
    ["drivers-license-front.jpg", 1_258_291],
    ["dti-certificate.pdf", 860_000],
    ["drivers-license-front.jpg", 1_258_291]
  ]);

  await field(page, "Registered business name").fill("SoundCraft Audio Trading");
  await field(page, "DTI / SEC registration no.").fill("DTI-3810-2219");
  await field(page, "TIN (Taxpayer Identification Number)").fill("123-456-789-000");
  await expectNoSeriousA11yProblems(page, "business verification");
  await button(page, "Continue to payouts").click();
  await expect(page).toHaveURL(/\?step=payout$/);
  expect(s.bodies["PUT /api/v1/seller/store/verification"]).toEqual([{ businessType: "REGISTERED_BUSINESS", legalName: "SoundCraft Audio Trading", registrationNo: "DTI-3810-2219", tin: "123-456-789-000" }]);

  // Back: the TIN is never shown again (only its last 3 digits); without changes Continue saves nothing…
  await button(page, "Back").click();
  await expect(h1(page)).toHaveText("Verify your business");
  await expect(field(page, "TIN (Taxpayer Identification Number)")).toHaveValue("");
  await expect(field(page, "TIN (Taxpayer Identification Number)")).toHaveAccessibleDescription(/^Saved, ending in 000\./);
  await button(page, "Continue to payouts").click();
  await expect(h1(page)).toHaveText("Where should we send your money?");
  expect(s.bodies["PUT /api/v1/seller/store/verification"]).toHaveLength(1);
  // …and a change needs the TIN again.
  await button(page, "Back").click();
  await field(page, "Registered business name").fill("SoundCraft Audio Trading Co.");
  await button(page, "Continue to payouts").click();
  await expect(field(page, "TIN (Taxpayer Identification Number)")).toHaveAccessibleDescription("Enter your TIN again to save these changes");
  expect(blocked).toEqual([]);
});

test("payout account: GCash or a bank, and a saved account shows only its last 4 digits", async ({ page }) => {
  const { s } = await fakeSeller(page, { store: readyStore({ payoutAccount: null }) });
  await page.goto("/seller/onboarding?step=payout");
  await expect(h1(page)).toHaveText("Where should we send your money?");
  await button(page, "Continue to review").click();
  await expect(field(page, "Account name")).toHaveAccessibleDescription("Enter the account name");
  await expect(field(page, "GCash number")).toHaveAccessibleDescription("Enter your GCash number");
  await field(page, "GCash number").fill("12345");
  await button(page, "Continue to review").click();
  await expect(field(page, "GCash number")).toHaveAccessibleDescription("Enter a mobile number like 0917 123 4567");

  await main(page).getByRole("radio", { name: /^Bank account/ }).check();
  await expect(field(page, "Account number")).toHaveValue(""); // a new method starts with an empty number
  await button(page, "Continue to review").click();
  await expect(field(page, "Bank")).toHaveAccessibleDescription("Choose your bank");
  await expect(field(page, "Account number")).toHaveAccessibleDescription("Enter the account number");
  expect(s.writes).toEqual([]);
  await expect(field(page, "Bank").locator("option")).toHaveCount(14); // "Choose your bank" and the API's 13 banks
  await field(page, "Bank").selectOption("BDO Unibank");
  await field(page, "Account name").fill("SoundCraft Audio Trading");
  await field(page, "Account number").fill("0012 3456 7890");
  await expectNoSeriousA11yProblems(page, "payout account");
  await button(page, "Continue to review").click();
  await expect(page).toHaveURL(/\?step=review$/);
  expect(s.bodies["PUT /api/v1/seller/store/payout-account"]).toEqual([{ method: "BANK", bankName: "BDO Unibank", accountName: "SoundCraft Audio Trading", accountNumber: "0012 3456 7890" }]);
  await expect(main(page).getByText("BDO Unibank •••• 7890")).toBeVisible();

  // Back: the saved account, with Change; Continue doesn't send it again.
  await button(page, "Back").click();
  await expect(main(page).getByText("BDO Unibank •••• 7890")).toBeVisible();
  await expect(button(page, "Change")).toBeVisible();
  await button(page, "Continue to review").click();
  await expect(h1(page)).toHaveText("Check and submit");
  expect(s.bodies["PUT /api/v1/seller/store/payout-account"]).toHaveLength(1);
});

test("review and submit: what's missing links to its step, and submitting makes you a seller", async ({ page }) => {
  const { s } = await fakeSeller(page, { store: readyStore({ payoutAccount: null }) });
  await page.goto("/seller/onboarding?step=review");
  await expect(h1(page)).toHaveText("Check and submit");
  await expect(main(page).getByText("Step 4 of 4", { exact: true })).toBeVisible();
  const missing = main(page).getByRole("group", { name: "Finish these first" });
  await expect(missing.getByRole("link")).toHaveText(["Add a payout account"]);
  await button(page, "Submit for review").click();
  await expect(missing).toBeFocused();
  expect(s.writes).toEqual([]); // nothing to send yet
  await missing.getByRole("link", { name: "Add a payout account" }).click();
  await expect(h1(page)).toHaveText("Where should we send your money?");

  s.store!.payoutAccount = { method: "GCASH", bankName: null, accountName: "Maria Santos", last4: "4567", verifiedAt: null };
  await page.goto("/seller/onboarding?step=review");
  await expect(missing).toHaveCount(0);
  const summary = (name: string) => main(page).getByRole("region", { name });
  await expect(summary("Store details").locator("dd")).toHaveText(["SoundCraft Audio", "Electronics", "Quezon City", "None (your initials are shown)"]);
  await expect(summary("Business verification").locator("dd")).toHaveText(["Registered business", "SoundCraft Audio Trading", "DTI-3810-2219", "Ending in 000", "Government ID, DTI certificate"]);
  await expect(summary("Payout account").locator("dd")).toHaveText(["GCash •••• 4567", "Maria Santos"]);
  await expect(summary("Business verification").getByRole("link", { name: "Edit business verification" })).toHaveAttribute("href", "/seller/onboarding?step=verification");
  await expect(main(page).getByRole("link", { name: "Terms of service" })).toHaveAttribute("href", "/info/terms");
  await expectNoSeriousA11yProblems(page, "review and submit");

  await button(page, "Submit for review").click();
  await expect(h1(page)).toHaveText("Thanks! We're reviewing SoundCraft Audio");
  expect(s.writes).toEqual(["POST /api/v1/seller/store/submit", "POST /api/v1/auth/refresh"]); // the new pass carries the seller role
  await expect(main(page).getByRole("link", { name: "Add your first product" })).toHaveAttribute("href", "/seller/products/new");
  await expectNoSeriousA11yProblems(page, "under review");
  await main(page).getByRole("link", { name: "Go to Seller Center" }).click();
  await expect(page).toHaveURL(/\/seller$/);
  await expect(h1(page)).toHaveText("Dashboard");
});

test("leaving a step with unsaved changes asks first, in the shared Modal", async ({ page }) => {
  await fakeSeller(page, { store: draftStore() });
  await page.goto("/seller/onboarding?step=details");
  await field(page, "Ships from").fill("Pasig");
  await page.getByRole("link", { name: "Save and exit" }).click();
  const dialog = page.getByRole("dialog", { name: "Leave without saving?" });
  await expect(dialog).toHaveAccessibleDescription("Your changes on this step aren't saved yet.");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\?step=details$/);
  await expect(field(page, "Ships from")).toHaveValue("Pasig");

  await page.getByRole("link", { name: "Save and exit" }).click();
  await dialog.getByRole("button", { name: "Leave without saving" }).click();
  await expect(page).toHaveURL(/\/$/);

  // Nothing changed: no question.
  await page.goto("/seller/onboarding?step=details");
  await expect(h1(page)).toHaveText("Tell buyers about your store");
  await page.getByRole("link", { name: "Save and exit" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("changes requested: the review team's note, a locked name, and a payout change that asks to confirm it's you", async ({ page }) => {
  const note = "The DTI certificate photo is blurry. Please upload a clearer scan.";
  const { s } = await fakeSeller(page, {
    role: "SELLER",
    store: readyStore({ status: "CHANGES_REQUESTED", submittedAt: "2026-12-08T03:00:00.000Z", review: { status: "CHANGES_REQUESTED", note, reviewedAt: "2026-12-09T03:00:00.000Z" } })
  });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("Check your changes and submit again");
  await expect(main(page).getByText("Our review team asked for changes")).toBeVisible();
  await expect(main(page).getByText(note)).toBeVisible();

  await page.goto("/seller/onboarding?step=details");
  await expect(field(page, "Store name")).toBeDisabled();
  await expect(field(page, "Store name")).toHaveAccessibleDescription("Your store name can't change after submitting. Contact us to rename it.");

  await page.goto("/seller/onboarding?step=payout");
  await button(page, "Change").click();
  await field(page, "Account name").fill("Maria Santos");
  await field(page, "GCash number").fill("0917 555 0142");
  await button(page, "Continue to review").click();
  await confirmWithPassword(page);
  await expect(h1(page)).toHaveText("Check your changes and submit again");
  expect(s.writes.filter((w) => w.includes("payout-account") || w.includes("confirm"))).toEqual([
    "PUT /api/v1/seller/store/payout-account", // 403 REAUTH_REQUIRED
    "POST /api/v1/auth/confirm",
    "PUT /api/v1/seller/store/payout-account"
  ]);
  await expect(main(page).getByText("GCash •••• 0142")).toBeVisible();

  await button(page, "Submit again").click();
  await expect(h1(page)).toHaveText("Thanks! We're reviewing SoundCraft Audio");
});

test("where the store stands: under review, open, rejected, suspended, and admin accounts", async ({ page }) => {
  // Submitted on another device: the pass still says shopper, so it's renewed once.
  let fake = await fakeSeller(page, { role: "CUSTOMER", store: readyStore({ status: "PENDING", submittedAt: "2026-12-10T03:00:00.000Z" }) });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("Thanks! We're reviewing SoundCraft Audio");
  await expect.poll(() => fake.s.refreshes).toBe(1);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  fake = await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "APPROVED", approvedAt: "2026-12-09T03:00:00.000Z" }) });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("SoundCraft Audio is open");
  await expect(main(page)).toContainText("Approved on Dec 9, 2026.");
  await expect(main(page).getByRole("link", { name: "View your store" })).toHaveAttribute("href", "/stores/soundcraft-audio");
  expect(fake.s.refreshes).toBe(0);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await fakeSeller(page, { role: "CUSTOMER", store: readyStore({ status: "REJECTED", review: { status: "REJECTED", note: "We couldn't verify the ID.", reviewedAt: null } }) });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("We couldn't approve your store");
  await expect(main(page)).toContainText("We couldn't verify the ID.");
  await expectNoSeriousA11yProblems(page, "rejected");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "SUSPENDED", suspension: { at: "2026-12-10T03:00:00.000Z", reason: "Selling counterfeit earbuds.", until: "2026-12-17T03:00:00.000Z" } }) });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("SoundCraft Audio is suspended");
  await expect(main(page)).toContainText("Selling counterfeit earbuds.");
  await expect(main(page)).toContainText("Your store is hidden from shoppers until Dec 17, 2026.");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await fakeSeller(page, { role: "ADMIN" });
  await page.goto("/seller/onboarding");
  await expect(h1(page)).toHaveText("Admin accounts can't open a store");
});

test("the open step is in the address: reload keeps it, and a step that can't open yet shows step 1", async ({ page }) => {
  await fakeSeller(page);
  await page.goto("/seller/onboarding?step=payout"); // no store yet
  await expect(h1(page)).toHaveText("Tell buyers about your store");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await fakeSeller(page, { store: draftStore() });
  await page.goto("/seller/onboarding?step=payout");
  await expect(h1(page)).toHaveText("Where should we send your money?");
  await page.reload();
  await expect(h1(page)).toHaveText("Where should we send your money?");
  await button(page, "Back").click();
  await expect(page).toHaveURL(/\?step=verification$/);
  await page.goBack();
  await expect(h1(page)).toHaveText("Where should we send your money?");
});

test("layout: steps, form and Why sell side by side on desktops; a short bar and Why sell last on phones", async ({ page }, info) => {
  await fakeSeller(page, { store: draftStore() });
  await page.goto("/seller/onboarding?step=verification");
  await expect(h1(page)).toHaveText("Verify your business");
  const steps = page.getByRole("navigation", { name: "Steps to open your store" });
  const form = main(page).locator("section").filter({ has: h1(page) });
  const why = page.getByRole("complementary", { name: "Why sell on Vendora" });
  await expect(why.getByRole("listitem")).toHaveText([
    "0% commission for your first 30 days",
    "Weekly payouts to your bank or GCash",
    "Simple tools for products, orders and payouts",
    "Buyer protection builds trust in new stores"
  ]);
  const box = async (l: Locator) => (await l.boundingBox())!;
  if (phone(info)) {
    await expect(steps).toBeHidden();
    expect((await box(why)).y).toBeGreaterThan((await box(form)).y + (await box(form)).height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  } else {
    await expect(steps.getByRole("link", { name: "Store details (done)" })).toHaveAttribute("href", "/seller/onboarding?step=details");
    await expect(steps.locator("[aria-current=step]")).toContainText("Business verification");
    const [a, b, c] = [await box(steps), await box(form), await box(why)];
    expect(Math.round(a.width)).toBe(260);
    expect(Math.round(c.width)).toBe(300);
    expect(a.x + a.width).toBeLessThan(b.x);
    expect(b.x + b.width).toBeLessThan(c.x);
    expect(Math.round(c.x + c.width - a.x)).toBe(1200); // Figma's 1,200-wide content
  }
  await expectNoSeriousA11yProblems(page, "onboarding layout");
});
