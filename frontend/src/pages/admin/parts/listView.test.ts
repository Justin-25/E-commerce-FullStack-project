import { describe, expect, it } from "vitest";
import { listHref, parseListView, tabCount } from "./listView";

const TABS = ["open", "closed"] as const;

describe("an Admin list's address", () => {
  it("keeps the tab, search and page; defaults are left out, anything unknown is the default", () => {
    const view = { tab: "closed", q: "glow & co", page: 2 } as const;
    expect(listHref("/admin/x", view, "open")).toBe("/admin/x?tab=closed&q=glow+%26+co&page=2");
    expect(parseListView(new URLSearchParams("tab=closed&q=glow+%26+co&page=2"), TABS)).toEqual(view);
    expect(listHref("/admin/x", { tab: "open", q: "", page: 1 }, "open")).toBe("/admin/x");
    expect(parseListView(new URLSearchParams("tab=nope&page=-3&q=%20"), TABS)).toEqual({ tab: "open", q: "", page: 1 });
    expect(parseListView(new URLSearchParams(`page=999&q=${"x".repeat(300)}`), TABS)).toEqual({ tab: "open", q: "x".repeat(100), page: 50 });
  });

  it("counts after a tab's name, once they're known", () => {
    expect([tabCount(0), tabCount(1286), tabCount(undefined)]).toEqual([" (0)", " (1,286)", undefined]);
  });
});
