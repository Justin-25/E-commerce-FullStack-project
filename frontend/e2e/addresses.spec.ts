import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json } from "./fakeApi";

// F2c-1: Addresses. The fake server keeps state and answers like the real one (addresses.service.ts and
// addresses.schemas.ts): default first then newest, the first address becomes the default, a removed default passes to
// the newest one left, at most 10, and the same field rules and messages.

const id = (n: number) => `0193b2c4-0000-7000-8000-${String(n).padStart(12, "0")}`;
const err = (code: string, message: string, more: object = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
type Stored = { id: string; label: string | null; fullName: string; phone: string; region: string; province: string | null; city: string; barangay: string; street: string; postalCode: string; isDefault: boolean; createdAt: string };

const HOME: Omit<Stored, "id" | "isDefault" | "createdAt"> = { label: "Home", fullName: "Maria Santos", phone: "+639175550142", region: "NCR", province: null, city: "Manila", barangay: "Brgy. 669", street: "Unit 12B, 1501 Roxas Blvd", postalCode: "1000" };
const OFFICE: Omit<Stored, "id" | "isDefault" | "createdAt"> = { label: "Office", fullName: "Maria Santos", phone: "+639175550142", region: "NCR", province: null, city: "Makati City", barangay: "Bel-Air", street: "9F, 123 Paseo de Roxas", postalCode: "1226" };

async function addressServer(page: Page, { start = [HOME, OFFICE] as Omit<Stored, "id" | "isDefault" | "createdAt">[], extra = {} as Record<string, (r: Route) => unknown> } = {}) {
  let seq = 0;
  const stamp = () => new Date(Date.UTC(2026, 10, 1) + ++seq * 60_000).toISOString();
  const s = {
    list: start.map((a, i) => ({ ...a, id: id(i + 1), isDefault: i === 0, createdAt: stamp() })) as Stored[],
    bodies: [] as [string, unknown][]
  };
  const sorted = () => [...s.list].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.createdAt.localeCompare(a.createdAt));
  const normalize = (p: string) => /^(?:\+?63|0)?(9\d{9})$/.exec(p.replace(/[\s().-]/g, ""))?.[1];
  const check = (b: Record<string, unknown>) => {
    const fields: { path: string; message: string }[] = [];
    if (!normalize(String(b.phone ?? ""))) fields.push({ path: "phone", message: "Enter a Philippine mobile number, e.g. 0917 123 4567" });
    if (String(b.street ?? "").includes("Nowhere")) fields.push({ path: "street", message: "We can't deliver to this street" }); // a refusal only the server knows
    return fields;
  };
  const stored = (b: Record<string, unknown>) => ({ ...(b as Omit<Stored, "id" | "isDefault" | "createdAt" | "phone">), phone: `+63${normalize(String(b.phone))}` });
  const byId = (r: Route) => s.list.find((a) => r.request().url().includes(a.id));

  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: {
      "GET /api/v1/addresses": (r) => json(r, 200, { addresses: sorted() }),
      "POST /api/v1/addresses": (r) => {
        const b = r.request().postDataJSON() as Record<string, unknown>;
        s.bodies.push(["POST", b]);
        const fields = check(b);
        if (fields.length) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields }));
        if (s.list.length >= 10) return json(r, 409, err("CONFLICT", "You can save up to 10 addresses. Remove one to add another."));
        const { isDefault, ...rest } = b;
        const makeDefault = isDefault === true || s.list.length === 0;
        if (makeDefault) s.list.forEach((a) => (a.isDefault = false));
        const a = { ...stored(rest), id: id(100 + seq), isDefault: makeDefault, createdAt: stamp() } as Stored;
        s.list.push(a);
        return json(r, 201, { address: a });
      },
      ...Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          [`PUT /api/v1/addresses/${id(i + 1)}`, (r: Route) => {
            const b = r.request().postDataJSON() as Record<string, unknown>;
            s.bodies.push(["PUT", b]);
            const a = byId(r);
            if (!a) return json(r, 404, err("NOT_FOUND", "This address doesn't exist."));
            const fields = check(b);
            if (fields.length) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields }));
            Object.assign(a, stored(b));
            return json(r, 200, { address: a });
          }],
          [`DELETE /api/v1/addresses/${id(i + 1)}`, (r: Route) => {
            const a = byId(r);
            if (!a) return json(r, 404, err("NOT_FOUND", "This address doesn't exist."));
            s.list = s.list.filter((x) => x !== a);
            const [next] = sorted();
            if (a.isDefault && next) next.isDefault = true;
            return json(r, 200, { deleted: true });
          }],
          [`POST /api/v1/addresses/${id(i + 1)}/default`, (r: Route) => {
            const a = byId(r);
            if (!a) return json(r, 404, err("NOT_FOUND", "This address doesn't exist."));
            s.list.forEach((x) => (x.isDefault = x === a));
            return json(r, 200, { address: a });
          }]
        ]).flat()
      ),
      ...extra
    }
  });
  return s;
}

const cards = (page: Page) => page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) });
const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const addButton = (page: Page, info: { project: { name: string } }) =>
  phone(info) ? page.getByRole("link", { name: "Add a new address" }) : page.getByRole("main").getByRole("link", { name: "Add address" });

test("the list: the default first with its badge, Figma's three lines, and a way to add on every screen size", async ({ page }, info) => {
  await addressServer(page);
  await page.goto("/account/addresses");
  await expect(page).toHaveTitle("Addresses · Vendora");
  await expect(page.getByRole("heading", { level: 1, name: "Addresses" })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  const home = cards(page).first();
  await expect(home).toHaveAccessibleName("Home, default address");
  await expect(home.getByText("Default", { exact: true })).toBeVisible();
  await expect(home.getByText("Maria Santos · 0917 555 0142")).toBeVisible();
  await expect(home.getByText("Unit 12B, 1501 Roxas Blvd, Brgy. 669")).toBeVisible(); // "Brgy." isn't doubled
  await expect(home.getByText("Manila, Metro Manila 1000")).toBeVisible();
  await expect(home.getByRole("button", { name: "Set as default: Home" })).toHaveCount(0);
  const office = cards(page).nth(1);
  await expect(office.getByText("9F, 123 Paseo de Roxas, Brgy. Bel-Air")).toBeVisible();
  await expect(office.getByRole("link", { name: "Edit Office" })).toHaveAttribute("href", `/account/addresses/${id(2)}/edit`);
  await expect(addButton(page, info)).toBeVisible();
  if (phone(info)) {
    // The bar stays above the tab bar while the list scrolls.
    const bar = await page.getByRole("link", { name: "Add a new address" }).boundingBox();
    const tabs = await page.getByRole("navigation", { name: "Main" }).boundingBox();
    expect(bar!.y + bar!.height).toBeLessThanOrEqual(tabs!.y);
  } else {
    await expect(page.getByRole("link", { name: "Add a new address" })).toBeVisible(); // the dashed tile
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "addresses");
});

test("no addresses yet: one button to add the first, which becomes the default without asking", async ({ page }) => {
  const s = await addressServer(page, { start: [] });
  await page.goto("/account/addresses");
  await expect(page.getByRole("heading", { name: "No saved addresses yet" })).toBeVisible();
  await expectNoSeriousA11yProblems(page, "no addresses");
  await page.getByRole("main").getByRole("link", { name: "Add address" }).click();
  await expect(page).toHaveURL(/\/account\/addresses\/new$/);
  await expect(page.getByRole("heading", { level: 1, name: "Add an address" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Use as my default address" })).toHaveCount(0);
  const f = page.getByRole("main");
  await f.getByLabel("Full name").fill("Maria Santos");
  await f.getByLabel("Mobile number").fill("0917 555 0142");
  await f.getByLabel("Region").selectOption("NCR");
  await f.getByLabel("City or municipality").fill("Makati City");
  await f.getByLabel("Barangay").fill("Bel-Air");
  await f.getByLabel("House number, street and building").fill("9F, 123 Paseo de Roxas");
  await f.getByLabel("Postal code").fill("1226");
  await f.getByRole("button", { name: "Save address" }).last().click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toHaveAccessibleName("Makati City, default address"); // no label: the city names it
  expect(s.bodies).toEqual([["POST", { label: null, fullName: "Maria Santos", phone: "0917 555 0142", region: "NCR", province: null, city: "Makati City", barangay: "Bel-Air", street: "9F, 123 Paseo de Roxas", postalCode: "1226", isDefault: false }]]);
});

test("add: every problem next to its field, the province only outside Metro Manila, then saved as the new default", async ({ page }, info) => {
  const s = await addressServer(page);
  await page.goto("/account/addresses");
  await addButton(page, info).click();
  const f = page.getByRole("main");
  const save = () => f.getByRole("button", { name: "Save address" }).filter({ visible: true }).click();
  await save();
  await expect(f.getByLabel("Full name")).toHaveAccessibleDescription("Enter the full name");
  await expect(f.getByLabel("Mobile number")).toHaveAccessibleDescription("Enter a mobile number");
  await expect(f.getByLabel("Region")).toHaveAccessibleDescription("Choose a region");
  await expect(f.getByLabel("Postal code")).toHaveAccessibleDescription("Use the 4-digit postal code");
  await expect(f.getByLabel("Label (optional)")).toHaveAccessibleDescription("e.g. Home, Office, Lola's house"); // fine: optional
  await expect(f.getByLabel("Full name")).toBeFocused(); // the first field with a problem
  await expectNoSeriousA11yProblems(page, "address form with errors");
  expect(s.bodies).toEqual([]); // nothing sent

  await expect(f.getByLabel("Province")).toBeVisible(); // no region yet: asked like everywhere outside Metro Manila
  await f.getByLabel("Region").selectOption({ label: "Metro Manila (NCR)" });
  await expect(f.getByLabel("Province")).toHaveCount(0);
  await f.getByLabel("Region").selectOption({ label: "Central Visayas" });
  await expect(f.getByLabel("Region")).not.toHaveAccessibleDescription("Choose a region"); // cleared by the change
  await f.getByLabel("Label (optional)").fill("Lola's house");
  await f.getByLabel("Full name").fill("Maria Santos");
  await f.getByLabel("Mobile number").fill("0917 555 0142");
  await f.getByLabel("City or municipality").fill("Cebu City");
  await f.getByLabel("Barangay").fill("Lahug");
  await f.getByLabel("House number, street and building").fill("Unit 3B, 12 Nowhere Lane");
  await f.getByLabel("Postal code").fill("6000");
  await save();
  await expect(f.getByLabel("Province")).toHaveAccessibleDescription("Enter the province");
  await f.getByLabel("Province").fill("Cebu");
  await f.getByRole("checkbox", { name: "Use as my default address" }).check();
  await save();
  // Only the server knows this one: it still lands next to its field.
  await expect(f.getByLabel("House number, street and building")).toHaveAccessibleDescription("We can't deliver to this street");
  await expect(f.getByLabel("House number, street and building")).toBeFocused();
  await f.getByLabel("House number, street and building").fill("Unit 3B, 12 Gorordo Avenue");
  await save();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).first()).toHaveAccessibleName("Lola's house, default address");
  await expect(cards(page).first().getByText("Cebu City, Cebu 6000")).toBeVisible();
  expect(s.bodies.at(-1)).toEqual(["POST", { label: "Lola's house", fullName: "Maria Santos", phone: "0917 555 0142", region: "Central Visayas", province: "Cebu", city: "Cebu City", barangay: "Lahug", street: "Unit 3B, 12 Gorordo Avenue", postalCode: "6000", isDefault: true }]);
});

test("edit: the form starts with the address as people write it, and saves every field", async ({ page }) => {
  const s = await addressServer(page);
  await page.goto("/account/addresses");
  await page.getByRole("link", { name: "Edit Office" }).click();
  await expect(page).toHaveURL(new RegExp(`/account/addresses/${id(2)}/edit$`));
  await expect(page.getByRole("heading", { level: 1, name: "Edit address" })).toBeVisible();
  const f = page.getByRole("main");
  await expect(f.getByLabel("Mobile number")).toHaveValue("0917 555 0142"); // stored as +639175550142
  await expect(f.getByLabel("Region")).toHaveValue("NCR");
  await expect(f.getByLabel("Province")).toHaveCount(0);
  await expect(f.getByRole("checkbox")).toHaveCount(0); // "Set as default" is on the list
  await f.getByLabel("Postal code").fill("122");
  await f.getByRole("button", { name: "Save changes" }).filter({ visible: true }).click();
  await expect(f.getByLabel("Postal code")).toHaveAccessibleDescription("Use the 4-digit postal code");
  await f.getByLabel("Postal code").fill("1227");
  await f.getByRole("button", { name: "Save changes" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(cards(page).nth(1).getByText("Makati City, Metro Manila 1227")).toBeVisible();
  expect(s.bodies).toEqual([["PUT", { label: "Office", fullName: "Maria Santos", phone: "0917 555 0142", region: "NCR", province: null, city: "Makati City", barangay: "Bel-Air", street: "9F, 123 Paseo de Roxas", postalCode: "1227" }]]);
});

test("edit: an address that's gone says so, with a way back", async ({ page }) => {
  await addressServer(page);
  await page.goto(`/account/addresses/${id(99)}/edit`);
  await expect(page.getByText("This address doesn't exist anymore.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Back to addresses", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
});

test("remove: asks first, Cancel keeps it; removing the default passes it to the newest one left", async ({ page }) => {
  await addressServer(page);
  await page.goto("/account/addresses");
  const opener = page.getByRole("button", { name: "Remove Home" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Remove this address?");
  await expect(dialog).toHaveAccessibleDescription("“Home” (Unit 12B, 1501 Roxas Blvd, Manila) will be removed. Orders you already placed keep their own copy.");
  await expectNoSeriousA11yProblems(page, "remove this address?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(opener).toBeFocused();
  await expect(cards(page)).toHaveCount(2);

  await opener.click();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toHaveAccessibleName("Office, default address");
  await expect(page.getByRole("heading", { level: 1, name: "Addresses" })).toBeFocused(); // its card is gone
  await expect(page.getByRole("status").filter({ hasText: "Home was removed." })).toHaveCount(1);
});

test("set as default: moves to the top with the badge, focus stays on it, and it's announced", async ({ page }) => {
  await addressServer(page);
  await page.goto("/account/addresses");
  await page.getByRole("button", { name: "Set as default: Office" }).click();
  await expect(cards(page).first()).toHaveAccessibleName("Office, default address");
  await expect(cards(page).first()).toBeFocused();
  await expect(cards(page).nth(1).getByRole("button", { name: "Set as default: Home" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Office is now your default address." })).toHaveCount(1);
});

test("10 addresses: Add explains the limit instead of opening a form the server would refuse", async ({ page }, info) => {
  await addressServer(page, { start: Array.from({ length: 10 }, (_, i) => ({ ...OFFICE, label: `Place ${i + 1}` })) });
  await page.goto("/account/addresses");
  await expect(cards(page)).toHaveCount(10);
  const opener = phone(info) ? page.getByRole("button", { name: "Add a new address" }) : page.getByRole("main").getByRole("button", { name: "Add address" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("You have 10 addresses");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(opener).toBeFocused();
  await expect(page).toHaveURL(/\/account\/addresses$/);
});

test("a problem the form can't fix (10 already, made in another tab) shows above the form", async ({ page }) => {
  const s = await addressServer(page, { start: Array.from({ length: 9 }, (_, i) => ({ ...OFFICE, label: `Place ${i + 1}` })) });
  await page.goto("/account/addresses/new");
  s.list.push({ ...OFFICE, label: "From the other tab", id: id(10), isDefault: false, createdAt: new Date().toISOString() });
  const f = page.getByRole("main");
  await f.getByLabel("Full name").fill("Maria Santos");
  await f.getByLabel("Mobile number").fill("0917 555 0142");
  await f.getByLabel("Region").selectOption("NCR");
  await f.getByLabel("City or municipality").fill("Makati City");
  await f.getByLabel("Barangay").fill("Bel-Air");
  await f.getByLabel("House number, street and building").fill("9F, 123 Paseo de Roxas");
  await f.getByLabel("Postal code").fill("1226");
  await f.getByRole("button", { name: "Save address" }).filter({ visible: true }).click();
  await expect(page.getByRole("alert")).toHaveText("You can save up to 10 addresses. Remove one to add another.");
  await expect(page).toHaveURL(/\/account\/addresses\/new$/);
});

test("phones: Save stays reachable above the tab bar, a field with a problem isn't hidden behind it, and Back returns to the list", async ({ page }, info) => {
  test.skip(!phone(info), "phone layout");
  await addressServer(page);
  await page.goto(`/account/addresses/${id(2)}/edit`);
  await expect(page.getByRole("heading", { level: 1, name: "Edit address" })).toBeVisible();
  // The back arrow sits beside the title, as on the list.
  const back = await page.getByRole("link", { name: "Back to Addresses" }).boundingBox();
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(Math.abs(back!.y + back!.height / 2 - (title!.y + title!.height / 2))).toBeLessThan(6);
  const save = page.getByRole("button", { name: "Save changes" }).filter({ visible: true });
  await expect(save).toHaveCount(1);
  const box = await save.boundingBox();
  const tabs = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(tabs!.y);
  expect(box!.y).toBeGreaterThan(0);
  // The last field gets the problem; Save moves focus there, and it must land above the bar, where it can be seen. The
  // hard case: the field is already on screen but under the bar (the browser doesn't scroll for a field it sees).
  const postal = page.getByRole("main").getByLabel("Postal code");
  await postal.fill("12");
  const barTop = (await save.boundingBox())!.y;
  await postal.evaluate((el, top) => window.scrollBy(0, el.getBoundingClientRect().top - (top + 8)), barTop);
  expect((await postal.boundingBox())!.y).toBeGreaterThan(barTop); // set up: hidden behind the bar
  await save.click();
  await expect(postal).toBeFocused();
  const field = await postal.boundingBox();
  const bar = await save.boundingBox();
  expect(field!.y + field!.height).toBeLessThanOrEqual(bar!.y);
  await page.getByRole("link", { name: "Back to Addresses" }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
});
