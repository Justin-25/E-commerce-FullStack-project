import { expect, type Locator } from "@playwright/test";

/**
 * Product cards side by side look the same (the user's request, 2026-12-09): in each row the names take the same space
 * (2 lines, then "…"), the prices start at the same height (a product without reviews keeps the rating's space) and
 * the cart buttons sit on one line, whatever each card has (Free delivery or not). Run with reduced motion, so no
 * card is still sliding in.
 */
export async function expectCardsLinedUp(cards: Locator, where: string) {
  await expect(cards.first()).toBeVisible();
  const measured = await cards.evaluateAll((els) =>
    els.map((el) => {
      const top = (e: Element | null | undefined) => (e ? Math.round(e.getBoundingClientRect().top) : null);
      const controls = el.querySelectorAll("a, button");
      return {
        title: el.querySelector("h3")?.textContent ?? "",
        row: top(el),
        titleHeight: Math.round(el.querySelector("h3")?.getBoundingClientRect().height ?? 0),
        price: top(el.querySelector("[class*='type-price']")),
        button: top(controls[controls.length - 1])
      };
    })
  );
  const rows = new Map<number | null, typeof measured>();
  for (const m of measured) rows.set(m.row, [...(rows.get(m.row) ?? []), m]);
  expect(rows.size, `${where}: cards found`).toBeGreaterThan(0);
  for (const [row, cardsInRow] of rows) {
    if (cardsInRow.length < 2) continue;
    const first = cardsInRow[0]!;
    for (const c of cardsInRow.slice(1)) {
      const label = `${where}, row at ${row}px: "${c.title}" vs "${first.title}"`;
      expect(c.titleHeight, `${label} (name space)`).toBe(first.titleHeight);
      expect(c.price, `${label} (price)`).toBe(first.price);
      expect(c.button, `${label} (cart button)`).toBe(first.button);
    }
  }
}
