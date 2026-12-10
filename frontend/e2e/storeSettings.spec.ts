import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { doc, fakeSeller, file, readyStore, type FakeStore } from "./fakeSeller";

// F6a-2: Store settings (/seller/store; no Figma screen, laid out like Figma "Add Product"). The same fake server as
// onboarding (fakeSeller.ts, following the API's rules): a seller with a submitted store.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => main(page).getByRole("region", { name });
const field = (page: Page, label: string) => main(page).getByLabel(label, { exact: true });
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
async function choose(page: Page, opener: Locator, files: ReturnType<typeof file>) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), opener.click()]);
  await chooser.setFiles(files);
}
const confirmWithPassword = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();
};

/** An approved store: documents and the GCash account checked by our team. */
const openStore = (more: Partial<FakeStore> = {}) =>
  readyStore({
    status: "APPROVED",
    submittedAt: "2026-12-08T03:00:00.000Z",
    approvedAt: "2026-12-09T03:00:00.000Z",
    documents: [doc("GOV_ID", "jpg", 1_258_291, "VERIFIED"), doc("DTI_CERT", "pdf", 860_000, "VERIFIED")],
    payoutAccount: { method: "GCASH", bankName: null, accountName: "Maria Santos", last4: "4567", verifiedAt: "2026-12-09T03:00:00.000Z" },
    ...more
  });

test("store profile: saves on its own, the name stays locked, and a new logo uploads at once", async ({ page }) => {
  const { s } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  await page.goto("/seller/store");
  await expect(page).toHaveTitle("Store settings · Seller Center · Vendora");
  const profile = region(page, "Store profile");
  await expect(field(page, "Store name")).toHaveValue("SoundCraft Audio");
  await expect(field(page, "Store name")).toBeDisabled();
  await expect(field(page, "Store name")).toHaveAccessibleDescription("Your store name can't change after submitting. Contact us to rename it.");
  await expect(field(page, "What does your store sell?")).toHaveValue("electronics");

  await button(page, "Save changes").click();
  await expect(profile.getByRole("status")).toHaveText("No changes to save.");
  expect(s.writes).toEqual([]);

  // The form's own checks first, next to the field.
  await field(page, "Ships from").fill(" ");
  await button(page, "Save changes").click();
  await expect(field(page, "Ships from")).toHaveAccessibleDescription("Enter the city you ship from");
  await expect(field(page, "Ships from")).toBeFocused();
  expect(s.writes).toEqual([]);

  await field(page, "Ships from").fill("  Pasig City ");
  await field(page, "What does your store sell?").selectOption("Home & Kitchen");
  await field(page, "Description (optional)").fill("");
  await button(page, "Save changes").click();
  await expect(profile.getByRole("status")).toHaveText("Changes saved.");
  expect(s.bodies["PUT /api/v1/seller/store"]).toEqual([{ name: "SoundCraft Audio", category: "home-kitchen", description: null, shipsFrom: "Pasig City" }]);
  await expect(field(page, "Ships from")).toHaveValue("Pasig City");
  // Typing again: the note goes, as there's something new to save.
  await field(page, "Ships from").fill("Pasig");
  await expect(profile.getByRole("status")).toHaveText("");
  await field(page, "Ships from").fill("Pasig City");

  // The logo needs no Save: it's uploaded (Cloudinary) and set at once.
  const logo = profile.getByRole("group", { name: "Logo (optional)" });
  await expect(logo.getByText("SA", { exact: true })).toBeVisible(); // no logo yet: the store's initials
  await choose(page, logo.getByRole("button", { name: "Upload logo" }), file("soundcraft.png", "image/png"));
  await expect(logo.getByRole("img", { name: "Your store logo" })).toBeVisible();
  expect(s.writes.slice(-3)).toEqual(["POST /api/v1/seller/uploads", "POST cloudinary", "PUT /api/v1/seller/store/logo"]);
  await expect(logo.getByRole("button", { name: "Change logo" })).toBeVisible();
  await logo.getByRole("button", { name: "Remove" }).click();
  await expect(logo.getByRole("button", { name: "Upload logo" })).toBeVisible();
  expect(s.writes.at(-1)).toBe("DELETE /api/v1/seller/store/logo");
  await expectNoSeriousA11yProblems(page, "store settings");
});

test("payout account: Change asks to confirm it's you, then the new account waits for our check", async ({ page }) => {
  const { s } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  await page.goto("/seller/store");
  const payout = region(page, "Payout account");
  await expect(payout.getByText("GCash •••• 4567")).toBeVisible();
  await expect(payout.getByText("Verified", { exact: true })).toBeVisible();

  // Change, then Cancel: back to the saved account, nothing sent.
  await payout.getByRole("button", { name: "Change" }).click();
  await expect(field(page, "Account name")).toHaveValue("Maria Santos");
  await expect(field(page, "GCash number")).toHaveValue("");
  await expect(field(page, "GCash number")).toHaveAccessibleDescription("Saved: GCash •••• 4567. Enter the full number of the new account.");
  await payout.getByRole("button", { name: "Cancel" }).click();
  await expect(payout.getByText("GCash •••• 4567")).toBeVisible();

  await payout.getByRole("button", { name: "Change" }).click();
  await payout.getByRole("radio", { name: /^Bank account/ }).check();
  await payout.getByRole("button", { name: "Save payout account" }).click();
  await expect(field(page, "Bank")).toHaveAccessibleDescription("Choose your bank");
  await expect(field(page, "Account number")).toHaveAccessibleDescription("Enter the account number");
  expect(s.writes).toEqual([]);
  await field(page, "Bank").selectOption("BDO Unibank");
  await field(page, "Account name").fill("SoundCraft Audio Trading");
  await field(page, "Account number").fill("0012 3456 7890");
  await payout.getByRole("button", { name: "Save payout account" }).click();
  await confirmWithPassword(page);

  await expect(payout.getByText("BDO Unibank •••• 7890")).toBeVisible();
  await expect(payout.getByText("Waiting for check", { exact: true })).toBeVisible();
  await expect(payout.getByRole("status")).toHaveText("Payout account changed. We've emailed you about it.");
  expect(s.writes).toEqual([
    "PUT /api/v1/seller/store/payout-account", // 403 REAUTH_REQUIRED
    "POST /api/v1/auth/confirm",
    "PUT /api/v1/seller/store/payout-account"
  ]);
  expect(s.bodies["PUT /api/v1/seller/store/payout-account"]?.at(-1)).toEqual({ method: "BANK", bankName: "BDO Unibank", accountName: "SoundCraft Audio Trading", accountNumber: "0012 3456 7890" });
  await expectNoSeriousA11yProblems(page, "payout account changed");
});

test("business details: read-only, each document with our check, and Contact us", async ({ page }) => {
  await fakeSeller(page, {
    role: "SELLER",
    store: openStore({ documents: [doc("GOV_ID", "jpg", 1_258_291, "VERIFIED"), doc("DTI_CERT", "pdf", 860_000, "PENDING"), doc("BIR_2303", "pdf", 420_000, "REJECTED")] })
  });
  await page.goto("/seller/store");
  const business = region(page, "Business details");
  await expect(business).toContainText("We checked these when we reviewed your store, so they can't be changed here.");
  await expect(business.getByRole("textbox")).toHaveCount(0);
  await expect(business.getByRole("term")).toHaveText(["Seller type", "Business name", "DTI / SEC no.", "TIN"]);
  await expect(business.getByRole("definition")).toHaveText(["Registered business", "SoundCraft Audio Trading", "DTI-3810-2219", "Ending in 000"]);
  await expect(business.getByRole("listitem")).toHaveText([
    "Government IDJPG · 1.2 MB · added Dec 10, 2026Verified",
    "DTI certificatePDF · 840 KB · added Dec 10, 2026Waiting for check",
    "BIR Form 2303PDF · 410 KB · added Dec 10, 2026Not accepted"
  ]);
  await expect(business.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/info/contact");
});

test("where the store stands: under review, changes requested, rejected, suspended, and no store yet", async ({ page }) => {
  // Under review: everything but the business details can still change.
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "PENDING", submittedAt: "2026-12-08T03:00:00.000Z" }) });
  await page.goto("/seller/store");
  const status = region(page, "Store status");
  await expect(status.getByText("Under review", { exact: true })).toBeVisible();
  await expect(status).toContainText("We're reviewing SoundCraft Audio, submitted on Dec 8, 2026.");
  await expect(button(page, "Save changes")).toBeVisible();
  await expect(region(page, "Payout account").getByRole("button", { name: "Change" })).toBeVisible();

  // Changes requested: the review team's note, and back to the steps to fix it.
  const note = "The DTI certificate photo is blurry. Please upload a clearer scan.";
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "CHANGES_REQUESTED", submittedAt: "2026-12-08T03:00:00.000Z", review: { status: "CHANGES_REQUESTED", note, reviewedAt: "2026-12-09T03:00:00.000Z" } }) });
  await page.goto("/seller/store");
  await expect(status.getByText("Changes requested", { exact: true })).toBeVisible();
  await expect(status).toContainText(note);
  await expect(region(page, "Business details").getByRole("link", { name: "steps to open your store" })).toHaveAttribute("href", "/seller/onboarding");
  await status.getByRole("link", { name: "Fix and resubmit" }).click();
  await expect(page).toHaveURL(/\/seller\/onboarding$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your changes and submit again");

  // Suspended: the reason and until when; nothing can be changed.
  await fakeSeller(page, {
    role: "SELLER",
    store: openStore({ status: "SUSPENDED", suspension: { at: "2026-12-10T03:00:00.000Z", reason: "Several orders shipped late this month.", until: "2026-12-17T03:00:00.000Z" } })
  });
  await page.goto("/seller/store");
  await expect(status.getByText("Suspended", { exact: true })).toBeVisible();
  await expect(status).toContainText("Several orders shipped late this month.");
  await expect(status).toContainText("Your store is hidden from shoppers until Dec 17, 2026.");
  await expect(field(page, "Ships from")).toBeDisabled();
  await expect(field(page, "Description (optional)")).toBeDisabled();
  await expect(button(page, "Save changes")).toHaveCount(0);
  await expect(button(page, "Upload logo")).toHaveCount(0);
  await expect(region(page, "Payout account").getByRole("button")).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "suspended store settings");

  // Rejected: final, read-only.
  await fakeSeller(page, { role: "SELLER", store: readyStore({ status: "REJECTED", review: { status: "REJECTED", note: "We couldn't verify the ID.", reviewedAt: "2026-12-09T03:00:00.000Z" } }) });
  await page.goto("/seller/store");
  await expect(status.getByText("Not approved", { exact: true })).toBeVisible();
  await expect(status).toContainText("We couldn't verify the ID.");
  await expect(status).toContainText("This decision is final");
  await expect(button(page, "Save changes")).toHaveCount(0);

  // An account without a submitted store (shouldn't happen for a seller): back to the steps.
  await fakeSeller(page, { role: "SELLER", store: null });
  await page.goto("/seller/store");
  await expect(main(page).getByRole("heading", { name: "Finish opening your store" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Continue opening your store" })).toHaveAttribute("href", "/seller/onboarding");
});

test("a store suspended while the page was open: Save says why, and the page turns read-only", async ({ page }) => {
  const { s } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  await page.goto("/seller/store");
  await field(page, "Ships from").fill("Pasig City");
  s.store = { ...s.store!, status: "SUSPENDED", suspension: { at: "2026-12-10T03:00:00.000Z", reason: null, until: null } };
  await button(page, "Save changes").click();
  await expect(region(page, "Store profile").getByText("This store is suspended. Contact Vendora support.")).toBeVisible();
  await expect(region(page, "Store status").getByText("Suspended", { exact: true })).toBeVisible();
  await expect(button(page, "Save changes")).toHaveCount(0);
  // Unsaved changes that can't be saved any more: leaving doesn't ask.
  await region(page, "Business details").getByRole("link", { name: "Contact us" }).click();
  await expect(page).toHaveURL(/\/info\/contact$/);
});

test("leaving with unsaved changes asks first, for the profile and the payout account", async ({ page }) => {
  const { s } = await fakeSeller(page, { role: "SELLER", store: openStore() });
  await page.goto("/seller/store");
  const contact = region(page, "Business details").getByRole("link", { name: "Contact us" });
  const dialog = page.getByRole("dialog", { name: "Leave without saving?" });

  await field(page, "Description (optional)").fill("Speakers and turntables, tested in Quezon City.");
  await contact.click();
  await expect(dialog).toHaveAccessibleDescription("Your changes on this page aren't saved yet.");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/seller\/store$/);
  await button(page, "Save changes").click();
  await expect(region(page, "Store profile").getByRole("status")).toHaveText("Changes saved.");

  await region(page, "Payout account").getByRole("button", { name: "Change" }).click();
  await field(page, "GCash number").fill("0917 555 0142");
  await contact.click();
  await dialog.getByRole("button", { name: "Leave without saving" }).click();
  await expect(page).toHaveURL(/\/info\/contact$/);
  expect(s.writes).toEqual(["PUT /api/v1/seller/store"]);

  // Nothing changed: no question.
  await page.goto("/seller/store");
  await region(page, "Business details").getByRole("link", { name: "Contact us" }).click();
  await expect(page).toHaveURL(/\/info\/contact$/);
});

test("layout: status in a 360 px column on the right from 1280 px, on top on phones", async ({ page }, info) => {
  await fakeSeller(page, { role: "SELLER", store: openStore() });
  await page.goto("/seller/store");
  const status = (await region(page, "Store status").boundingBox())!;
  const profile = (await region(page, "Store profile").boundingBox())!;
  if (phone(info)) {
    expect(status.y + status.height).toBeLessThanOrEqual(profile.y);
    expect(Math.round(status.width)).toBe(Math.round(profile.width));
  } else {
    expect(status.x).toBeGreaterThan(profile.x + profile.width);
    expect(Math.round(status.width)).toBe(360);
    expect(Math.round(status.y)).toBe(Math.round(profile.y));
  }
  // The cards in reading order: status, then profile, payout and business details.
  await expect(main(page).getByRole("region")).toHaveText([/^Store status/, /^Store profile/, /^Payout account/, /^Business details/]);
});
