import { describe, expect, it } from "vitest";
import { cardPrivacy, dataTexts } from "./dataTexts";

describe("the words of Ask your data", () => {
  it("an admin's greeting names what their roles add, always in the same order", () => {
    expect(dataTexts("admin", []).greeting).toBe("Hi! Ask me about Vendora's sales, late shipping and stores. I only look things up; I can't change anything.");
    expect(dataTexts("admin", ["FINANCE"]).greeting).toContain("stores. Your roles add payouts and refunds. I only");
    expect(dataTexts("admin", ["MODERATION", "SUPPORT", "FINANCE"]).greeting).toContain("Your roles add seller applications and account numbers, payouts and refunds, and reported listings.");
  });

  it("a seller's is about their store, whatever roles are passed", () => {
    expect(dataTexts("seller", ["FINANCE"])).toEqual(dataTexts("seller"));
    expect(dataTexts("seller").privacy).toBe("Answers use only your store's data · no buyer details");
  });

  it("the dashboard card names the store", () => {
    expect(cardPrivacy("SoundCraft Audio")).toBe("Answers use only SoundCraft Audio's data · no buyer details");
    expect(cardPrivacy(null)).toBe("Admin · whole marketplace · by your roles · audit-logged");
  });
});
