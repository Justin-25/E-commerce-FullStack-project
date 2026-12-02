import { beforeEach, describe, expect, it } from "vitest";
import { formatCountdown, maskEmail, passwordStrength, rememberNext, safeNext, takeRememberedNext } from "./authUtils";

describe("safeNext: only pages on this site after signing in (no open redirect)", () => {
  it("keeps paths on this site, with their query and hash", () => {
    expect(safeNext("/orders")).toBe("/orders");
    expect(safeNext("/checkout?step=2#pay")).toBe("/checkout?step=2#pay");
  });
  it("refuses other websites and odd forms of them", () => {
    for (const bad of ["https://evil.example", "//evil.example/x", "/\\evil.example", "\\\\evil.example", "javascript:alert(1)", "evil.example", "/%5Cevil.example\\"]) {
      expect(safeNext(bad), bad).toBe("/");
    }
  });
  it("refuses the sign-in pages themselves (they would loop) and empty values", () => {
    expect(safeNext("/sign-in?next=/orders")).toBe("/");
    expect(safeNext("/verify-email")).toBe("/");
    expect(safeNext("")).toBe("/");
    expect(safeNext(null, "/account")).toBe("/account");
  });
});

describe("rememberNext / takeRememberedNext (the page to return to after Google)", () => {
  beforeEach(() => sessionStorage.clear());
  it("gives the page back once", () => {
    rememberNext("/checkout");
    expect(takeRememberedNext()).toBe("/checkout");
    expect(takeRememberedNext()).toBeNull();
  });
  it("doesn't keep the home page, and checks what it reads back", () => {
    rememberNext("/");
    expect(takeRememberedNext()).toBeNull();
    sessionStorage.setItem("vd_next", JSON.stringify({ next: "https://evil.example", at: Date.now() }));
    expect(takeRememberedNext()).toBe("/");
    sessionStorage.setItem("vd_next", "not json");
    expect(takeRememberedNext()).toBeNull();
  });
  it("forgets it after 10 minutes", () => {
    rememberNext("/checkout", 1_000_000);
    expect(takeRememberedNext(1_000_000 + 10 * 60_000 + 1)).toBeNull();
  });
});

describe("passwordStrength (the meter; the API makes the real decision)", () => {
  it("is empty for an empty field", () => expect(passwordStrength("")).toBeNull());
  it("calls short, common, repeated or digits-only passwords weak", () => {
    for (const p of ["Ab1!", "password123", "Qwerty!2026", "aaaaaaaaaaaa", "1234567890123"]) expect(passwordStrength(p), p).toBe("weak");
  });
  it("rewards length first, then variety", () => {
    expect(passwordStrength("abcdefgh")).toBe("fair");
    expect(passwordStrength("Maria2026!")).toBe("good");
    expect(passwordStrength("mangoes in manila")).toBe("strong");
    expect(passwordStrength("Mango-Rice-Bowl7")).toBe("strong");
  });
});

describe("maskEmail and formatCountdown", () => {
  it("masks like the design", () => {
    expect(maskEmail("maria.santos@gmail.com")).toBe("maria.s•••@gmail.com");
    expect(maskEmail("jo@vendora.ph")).toBe("j•••@vendora.ph");
    expect(maskEmail("not-an-email")).toBe("not-an-email");
  });
  it("counts down in m:ss", () => {
    expect(formatCountdown(899)).toBe("14:59");
    expect(formatCountdown(42)).toBe("0:42");
    expect(formatCountdown(0.2)).toBe("0:01");
    expect(formatCountdown(-5)).toBe("0:00");
  });
});
