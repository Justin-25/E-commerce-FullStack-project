import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * axe on the whole page: no serious or critical problems (contrast, names, labels, landmarks…).
 *
 * It runs with reduced motion switched on, so every section is fully shown and nothing is mid-animation: sections
 * below the fold (hidden until scrolled to) are checked too, and a fade can't make axe measure half-transparent text
 * (that made CI fail on /dev/ui in F1b). The page's own motion setting is restored afterwards.
 */
export async function expectNoSeriousA11yProblems(page: Page, where: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    // Something that started moving before (a Modal fading in) finishes first, so axe measures its final colors: text
    // checked half-faded reads as too faint. Endless ones (a busy spinner) aren't waited for.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${where} · ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`)).toEqual([]);
  } finally {
    await page.emulateMedia({ reducedMotion: null });
  }
}
