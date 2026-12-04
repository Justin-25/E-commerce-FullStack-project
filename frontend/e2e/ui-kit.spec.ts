import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";

// /dev/ui shows every base component. These tests check the behavior that's easy to get wrong: the shared Modal,
// keyboard use of tabs, radio cards and the toggle, form errors next to their field, and accessibility.

test.beforeEach(async ({ page }) => {
  await fakeApi(page);
  await page.goto("/dev/ui");
  await expect(page.getByRole("heading", { name: "UI kit" })).toBeVisible();
});

test("no serious accessibility problems on any component", async ({ page }) => {
  await expectNoSeriousA11yProblems(page, "ui kit");
});

test("delete confirmation: busy while waiting, can't be dismissed, then the result in the same Modal style", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open a delete confirmation" });
  await opener.click();
  const confirm = page.getByRole("dialog", { name: "Delete this address?" });
  await expect(confirm).toBeVisible();
  // Focus moved into the dialog.
  await expect(confirm.locator(":focus")).toHaveCount(1);
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(confirm.getByRole("button", { name: "Delete" })).toBeDisabled();
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape"); // ignored while busy
  await expect(confirm).toBeVisible();
  const done = page.getByRole("dialog", { name: "Address deleted" });
  await expect(done).toBeVisible();
  await done.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a Modal with a form: Enter submits, and an empty required field stops it", async ({ page }) => {
  await page.getByRole("button", { name: "Open “Confirm it's you”" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  const password = dialog.getByLabel("Password");
  await expect(password).toBeFocused();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeVisible(); // the browser's required check kept it open
  await password.fill("correct horse battery staple");
  await password.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Open “Confirm it's you”" })).toBeFocused(); // a field that takes focus must not lose the way back
});

test("form error sits next to its field and is linked to it", async ({ page }) => {
  const field = page.getByLabel("Full name");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription("Enter your full name (at least 2 letters).");
  await expect(page.getByLabel("Email", { exact: true })).toHaveAccessibleDescription("We'll send your receipts here");
});

test("keyboard: tabs and radio cards move with the arrow keys, the toggle with Space", async ({ page }) => {
  const tabs = page.getByRole("tablist", { name: "Order status" });
  await tabs.getByRole("tab", { name: "To ship (12)" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "Shipped (31)" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("The “shipped” list goes here.")).toBeVisible();

  const methods = page.getByRole("group", { name: "Payment method" });
  await methods.getByRole("radio", { name: /GCash/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(methods.getByRole("radio", { name: /Credit or debit card/ })).toBeChecked();
  // Cash on delivery is disabled, so it can't be chosen.
  await expect(methods.getByRole("radio", { name: /Cash on delivery/ })).toBeDisabled();

  const toggle = page.getByRole("switch", { name: "Order updates by email" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});

test("quantity stepper stops at its limits and says the new number", async ({ page }) => {
  const stepper = page.getByRole("group", { name: "Quantity of AuraSound Pro" });
  await expect(stepper.getByRole("button", { name: "Decrease quantity" })).toBeDisabled();
  for (let i = 0; i < 4; i++) await stepper.getByRole("button", { name: "Increase quantity" }).click();
  await expect(stepper.getByRole("status")).toHaveText("5");
  await expect(stepper.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
});

test("scroll-in motion: a section below the fold hides at once at load, then fades in when scrolled to", async ({ page }) => {
  // The Reveal wrapper around the last section, sampled every frame (in-between opacities mean it's animating).
  const sample = (ms: number) =>
    page.evaluate(async (duration) => {
      const el = document.querySelector("#icons")?.parentElement;
      const out: number[] = [];
      const start = performance.now();
      while (performance.now() - start < duration) {
        out.push(el ? Number(getComputedStyle(el).opacity) : -1);
        await new Promise((r) => requestAnimationFrame(r));
      }
      return out;
    }, ms);
  await page.reload(); // sample from the start of a fresh load
  await page.locator("#icons").waitFor({ state: "attached" });
  const atLoad = await sample(500);
  expect(atLoad.filter((o) => o > 0 && o < 1), "no fade-out at load").toEqual([]);
  expect(atLoad.at(-1)).toBe(0);
  await page.locator("#icons").scrollIntoViewIfNeeded();
  const onScroll = await sample(700);
  expect(onScroll.some((o) => o > 0 && o < 1), "fades in").toBe(true);
  expect(onScroll.at(-1)).toBe(1);
});

test("every filled button's label stays readable while hovered (WCAG AA, 4.5:1)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "phones have no hover");
  const tooLow: string[] = [];
  const seen = new Set<string>();
  for (const button of await page.locator("main button:enabled, main a").all()) {
    const look = await button.getAttribute("class");
    if (!look || seen.has(look) || !(await button.isVisible()) || !(await button.innerText()).trim()) continue;
    seen.add(look);
    await button.hover();
    const r = await button.evaluate((el) => {
      // Draws the color on white, so half-transparent hover colors count as what people see.
      const rgb = (color: string) => {
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 1, 1);
        c.fillStyle = color;
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (color: string) => rgb(color).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      // The text's own element: in the logo link, for example, the label inside has another color than the link.
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)).nextNode()?.parentElement ?? el;
      const { color } = getComputedStyle(text);
      const { backgroundColor } = getComputedStyle(el);
      const [a, b] = [light(color), light(backgroundColor)].sort((x, y) => y - x) as [number, number];
      const filled = !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(backgroundColor);
      return { label: el.textContent?.trim().slice(0, 40), filled, ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
    });
    if (r.filled && r.ratio < 4.5) tooLow.push(`${r.label}: ${r.ratio}:1`);
  }
  expect(seen.size, "kinds of buttons checked").toBeGreaterThan(5);
  expect(tooLow).toEqual([]);
});

test("a hovered red button turns Figma's bg/danger-hover (red/700, #B91C1C)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "phones have no hover");
  // The contrast test alone can't tell: plain red/600 also passes it, so a hover class that silently does nothing would too.
  const button = page.getByRole("main").getByRole("button", { name: "Delete" }).first();
  const background = () => button.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await background()).toBe("rgb(220, 38, 38)"); // red/600
  await button.hover();
  await expect.poll(background).toBe("rgb(185, 28, 28)");
});
