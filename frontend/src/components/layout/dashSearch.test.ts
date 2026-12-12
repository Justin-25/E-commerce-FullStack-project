import { describe, expect, it } from "vitest";
import type { AdminRole } from "@/auth/adminRoles";
import { adminSearch, sellerSearchHref } from "./dashSearch";

describe("the top bar's search", () => {
  it("searches orders (in every status) on the orders pages", () => {
    expect(sellerSearchHref("aura", "/seller/orders")).toBe("/seller/orders?tab=all&q=aura");
    expect(sellerSearchHref("aura", "/seller/orders/0193b2c4-0000-7000-8000-000000000001")).toBe("/seller/orders?tab=all&q=aura");
    expect(sellerSearchHref("", "/seller/orders")).toBe("/seller/orders");
  });
  it("searches orders anywhere for an order number, the way the API reads one", () => {
    for (const q of ["VD-21458", "vd21458", "#VD-21458", "#21458", "21458"]) expect(sellerSearchHref(q, "/seller")).toBe(`/seller/orders?tab=all&q=${encodeURIComponent(q)}`);
  });
  it("searches products otherwise (names and SKUs)", () => {
    expect(sellerSearchHref("SC-AURA-PRO-BLK", "/seller")).toBe("/seller/products?q=SC-AURA-PRO-BLK");
    expect(sellerSearchHref("boom & co", "/seller/products")).toBe("/seller/products?q=boom%20%26%20co");
    expect(sellerSearchHref("", "/seller/store")).toBe("/seller/products");
  });
});

describe("Admin's search opens a list the admin's roles allow", () => {
  const go = (roles: AdminRole[] | undefined, q: string, pathname = "/admin") => adminSearch(roles)?.href(q, pathname);
  it("says what it can find", () => {
    const words = (roles?: AdminRole[]) => adminSearch(roles)?.placeholder;
    expect([words(), words(["SUPPORT", "FINANCE"]), words(["SUPPORT"]), words(["FINANCE", "MODERATION"]), words(["MODERATION"])]).toEqual([
      "Search orders, sellers, users…",
      "Search orders, sellers, users…",
      "Search sellers, users…",
      "Search payouts, refunds…",
      "Search reported listings…"
    ]);
    expect(adminSearch([])).toBeNull();
  });
  it("Support: users, or stores on the stores pages; order numbers and payout references only with Finance", () => {
    expect(go(["SUPPORT"], "maria & co")).toBe("/admin/users?q=maria%20%26%20co");
    expect(go(["SUPPORT"], "", "/admin/audit")).toBe("/admin/users");
    expect(go(["SUPPORT"], "glow", "/admin/stores/0193b2c4")).toBe("/admin/stores?q=glow");
    expect(go(["SUPPORT"], "VD-21458")).toBe("/admin/users?q=VD-21458");
    expect(go(["SUPPORT", "FINANCE"], "VD-21458", "/admin/stores")).toBe("/admin/money/refunds?q=VD-21458");
    expect(go(["SUPPORT", "FINANCE"], "po-2026-1116-K4Q2")).toBe("/admin/money/payouts?q=po-2026-1116-K4Q2");
  });
  it("Finance: payouts by store or reference, refunds by order number or email", () => {
    expect(go(["FINANCE"], "Glow Lab")).toBe("/admin/money/payouts?q=Glow%20Lab");
    expect(go(["FINANCE"], "maria@example.com")).toBe("/admin/money/refunds?q=maria%40example.com");
    expect(go(["FINANCE"], "21458")).toBe("/admin/money/refunds?q=21458");
    expect([go(["FINANCE"], "", "/admin/money/refunds"), go(["FINANCE"], "", "/admin")]).toEqual(["/admin/money/refunds", "/admin/money/payouts"]);
  });
  it("Moderation: the listings", () => {
    expect(go(["MODERATION"], "smart watch")).toBe("/admin/moderation?q=smart%20watch");
  });
});
