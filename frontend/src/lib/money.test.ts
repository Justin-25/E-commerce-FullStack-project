import { describe, expect, it } from "vitest";
import { peso } from "./money";

describe("peso (Figma: ₱7,499)", () => {
  it.each([
    [749900, "₱7,499"],
    [89900, "₱899"],
    [109950, "₱1,099.50"],
    [100, "₱1"],
    [5, "₱0.05"],
    [0, "₱0"],
    [123456700, "₱1,234,567"],
    [-49900, "−₱499"]
  ])("%i centavos → %s", (centavos, text) => expect(peso(centavos)).toBe(text));
});
