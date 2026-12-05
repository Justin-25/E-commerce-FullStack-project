export type PageItem = number | "gap";

/** Figma's page numbers: "1 2 3 … 42", the current page with its neighbours, the first and the last. */
export function pageItems(page: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const shown = new Set([1, total, page - 1, page, page + 1]);
  if (page <= 3) [2, 3].forEach((n) => shown.add(n));
  if (page >= total - 2) [total - 2, total - 1].forEach((n) => shown.add(n));
  const sorted = [...shown].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const items: PageItem[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) items.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) items.push("gap");
    items.push(n);
  });
  return items;
}
