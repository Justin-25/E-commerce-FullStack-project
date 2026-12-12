// The address of an Admin list: its tab, search and page, so Back, reload and shared links work. Defaults are left out.

export type ListView<T extends string> = { tab: T; q: string; page: number };

/** The API's limits: 100 characters, 50 pages. */
const MAX_Q = 100;
const MAX_PAGE = 50;

/** "?page=3" → 3; nothing, or anything that isn't a page → 1. */
export function parsePage(params: URLSearchParams): number {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1;
}

/** ?tab=paid&q=glow&page=2; an unknown tab is the first one. */
export function parseListView<T extends string>(params: URLSearchParams, tabs: readonly [T, ...T[]]): ListView<T> {
  return {
    tab: tabs.find((t) => t === params.get("tab")) ?? tabs[0],
    q: (params.get("q") ?? "").trim().slice(0, MAX_Q),
    page: parsePage(params)
  };
}

export function listHref<T extends string>(path: string, view: ListView<T>, firstTab: T): string {
  const params = new URLSearchParams();
  if (view.tab !== firstTab) params.set("tab", view.tab);
  if (view.q) params.set("q", view.q);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

const count = new Intl.NumberFormat("en-US");
/** " (1,286)" after a tab's name; nothing until the numbers are in. */
export const tabCount = (n: number | undefined): string | undefined => (n === undefined ? undefined : ` (${count.format(n)})`);
