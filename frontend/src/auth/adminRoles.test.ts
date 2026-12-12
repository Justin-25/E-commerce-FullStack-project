import { describe, expect, it } from "vitest";
import { mayUse, rolesText } from "./adminRoles";

describe("admin roles", () => {
  it("are named in the same order everywhere; none is plain Admin", () => {
    expect(rolesText(["FINANCE", "SUPPORT"])).toBe("Support · Finance");
    expect(rolesText(["MODERATION"])).toBe("Moderation");
    expect(rolesText([])).toBe("Admin");
    expect(rolesText(undefined)).toBe("Admin");
  });

  it("decide what shows; unknown roles (an older API) hide nothing", () => {
    expect(mayUse(["SUPPORT"], "SUPPORT")).toBe(true);
    expect(mayUse(["SUPPORT"], "FINANCE")).toBe(false);
    expect(mayUse([], "FINANCE")).toBe(false);
    expect(mayUse([], undefined)).toBe(true); // the dashboard and the audit log are for every admin
    expect(mayUse(undefined, "FINANCE")).toBe(true);
  });
});
