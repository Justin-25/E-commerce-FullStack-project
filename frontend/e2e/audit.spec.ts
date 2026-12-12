import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeAudit, FE, LUMEN_ID, manyEntries, SAM } from "./fakeAudit";

// F7b: the audit log (/admin/audit, Figma "Audit Log — Desktop"), for every admin. The fake API filters like the
// backend (fakeAudit.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

type Info = { project: { name: string } };
const phone = (info: Info) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const rows = (page: Page, info: Info) => (phone(info) ? main(page).getByRole("list", { name: "The audit log, the newest first" }).getByRole("listitem") : main(page).getByRole("table").locator("tbody tr"));
const filter = (page: Page, name: string) => main(page).getByRole("button", { name });

test("every entry in plain words: when, what with its reason, who and from where", async ({ page }, info) => {
  await fakeAudit(page, { roles: ["MODERATION"] });
  await page.goto("/admin/audit");
  await expect(page).toHaveTitle("Audit log · Admin · Vendora");
  await expect(main(page)).toContainText("Read-only · every action and every look at sensitive data");
  await expect(rows(page, info)).toHaveText(
    phone(info)
      ? [
          "Suspended store Urban Threads PHCounterfeit listings reported by 3 buyers.Today, 9:41 AM · Sam Support · 203.177.12.4",
          "Marked payout PO-2026-1116-K4Q2 paidTransfer ref GCASH 9012 3456 7890Today, 9:12 AM · Fe Finance · 112.198.4.20",
          'Vendora AI flagged listing "Smart Watch Ultra 49mm" (GadgetHub Manila) (risk 91)CounterfeitYesterday, 11:30 PM · Vendora AI',
          "Started a two-step reset for Carlo ReyesMatched a selfie with the ID on file (video call).Yesterday, 4:03 PM · Sam Support · 203.177.12.4",
          "Viewed the full TIN of Lumen Home StudioYesterday, 2:15 PM · Sam Support · 203.177.12.4",
          "Approved store Lumen Home StudioA command on the serverNov 14, 9:00 AM"
        ]
      : [
          "Today, 9:41 AMSuspended store Urban Threads PHCounterfeit listings reported by 3 buyers.Sam Support203.177.12.4",
          "Today, 9:12 AMMarked payout PO-2026-1116-K4Q2 paidTransfer ref GCASH 9012 3456 7890Fe Finance112.198.4.20",
          'Yesterday, 11:30 PMVendora AI flagged listing "Smart Watch Ultra 49mm" (GadgetHub Manila) (risk 91)CounterfeitVendora AI—None',
          "Yesterday, 4:03 PMStarted a two-step reset for Carlo ReyesMatched a selfie with the ID on file (video call).Sam Support203.177.12.4",
          "Yesterday, 2:15 PMViewed the full TIN of Lumen Home StudioSam Support203.177.12.4",
          "Nov 14, 9:00 AMApproved store Lumen Home StudioA command on the server—None—None"
        ]
  );
  await expectNoSeriousA11yProblems(page, "the audit log");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("filter by area, by admin and by dates; the address keeps them, Back undoes the last", async ({ page }, info) => {
  await fakeAudit(page);
  await page.goto("/admin/audit");
  await filter(page, "Area: All areas").click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["All areas", "Stores", "Users", "Payouts", "Refunds", "Listings", "Admin roles", "Vendora AI"]);
  await page.getByRole("menuitemradio", { name: "Stores" }).click();
  await expect(page).toHaveURL(/\?area=stores$/);
  await expect(rows(page, info)).toHaveCount(3);
  await filter(page, "Admin: All admins").click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["All admins", "Fe Finance", "Sam Support"]);
  await page.getByRole("menuitemradio", { name: "Sam Support" }).click();
  await expect(rows(page, info)).toHaveCount(2);

  await filter(page, "Dates: All dates").click();
  const dialog = page.getByRole("dialog", { name: "Choose dates" });
  await expectNoSeriousA11yProblems(page, "the dates Modal");
  const first = dialog.getByLabel("First day");
  await expect(first).toHaveAttribute("max", "2026-11-17");
  await first.fill("2026-11-17");
  await dialog.getByLabel("Last day").fill("2026-11-16");
  await dialog.getByRole("button", { name: "Show these dates" }).click();
  await expect(first).toHaveAccessibleDescription("The start date is after the end date");
  await first.fill("2026-11-16");
  await dialog.getByRole("button", { name: "Show these dates" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`\\?area=stores&actor=${SAM.id}&from=2026-11-16&to=2026-11-16$`));
  await expect(rows(page, info)).toHaveCount(1);
  await expect(rows(page, info)).toContainText("Viewed the full TIN of Lumen Home Studio");
  await expect(filter(page, "Dates: Nov 16")).toBeVisible();

  await page.goBack();
  await expect(rows(page, info)).toHaveCount(2);
  await expect(filter(page, "Dates: All dates")).toBeVisible();
  await page.goForward();
  await filter(page, "Show all dates").click();
  await expect(page).toHaveURL(new RegExp(`\\?area=stores&actor=${SAM.id}$`));
  // What the admin sees, not "the last request": that one may still be on its way, or shared with an earlier one.
  await expect(filter(page, "Dates: All dates")).toBeVisible();
  await expect(rows(page, info)).toHaveCount(2);

  // Nothing fits: the way back clears every filter.
  await page.goto(`/admin/audit?area=refunds&actor=${FE.id}`);
  await expect(main(page).getByRole("heading", { name: "Nothing matches these filters" })).toBeVisible();
  await expect(filter(page, "Admin: Fe Finance")).toBeVisible();
  await main(page).getByRole("link", { name: "Clear the filters" }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(rows(page, info)).toHaveCount(6);
});

test("one record's log, by its name (other pages link here)", async ({ page }, info) => {
  await fakeAudit(page);
  await page.goto(`/admin/audit?target=${LUMEN_ID}`);
  await expect(rows(page, info)).toHaveCount(2);
  const only = main(page).getByRole("link", { name: "Only Lumen Home Studio (show everything)" });
  await expect(only).toBeVisible();
  await only.click();
  await expect(rows(page, info)).toHaveCount(6);
});

test("pages of 50; a mistyped address still shows the log; an empty log says so", async ({ page }, info) => {
  const s = await fakeAudit(page, { entries: manyEntries(120) });
  await page.goto("/admin/audit?area=nope&actor=me&from=2026-11-20&to=2026-11-01");
  await expect(rows(page, info)).toHaveCount(50);
  await expect(main(page)).toContainText("Showing 1–50 of 120");
  await expect(rows(page, info).first()).toContainText("Viewed the full TIN of Store 120");
  expect(s.asked[0]).toBe("page=1");
  await main(page).getByRole("link", { name: "Next" }).click();
  await main(page).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=3$/);
  await expect(rows(page, info)).toHaveCount(20);
  await expect(main(page).getByRole("link", { name: "Next" })).toHaveCount(0);
  s.entries = [];
  await page.goto("/admin/audit");
  await expect(main(page).getByRole("heading", { name: "Nothing recorded yet" })).toBeVisible();
});

test("a failed load can be tried again", async ({ page }, info) => {
  const s = await fakeAudit(page);
  s.fail["GET /admin/audit"] = [500, 500, 500];
  await page.goto("/admin/audit");
  await expect(main(page).getByText("We couldn't load the audit log")).toBeVisible({ timeout: 15_000 });
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(rows(page, info)).toHaveCount(6);
});
