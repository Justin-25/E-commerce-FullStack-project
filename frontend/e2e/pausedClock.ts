import { expect, type Locator, type Page } from "@playwright/test";

/**
 * With the page's clock paused, an answer from the API only reaches the screen when the clock moves (the data library
 * hands it over on a timer). This moves it a little at a time until `seen` shows, however long the answer takes: at most
 * a second of the page's time.
 */
export async function moveClockUntil(page: Page, seen: Locator) {
  await expect(async () => {
    await page.clock.runFor(10);
    expect(await seen.isVisible()).toBe(true);
  }).toPass({ intervals: [50], timeout: 5000 });
}
