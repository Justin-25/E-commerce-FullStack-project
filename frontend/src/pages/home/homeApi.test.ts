import { describe, expect, it } from "vitest";
import { countdownText } from "./homeApi";

describe("countdownText (Figma: Ends in 08h 42m 19s)", () => {
  it.each([
    [31_339, "08h 42m 19s"],
    [59, "00h 00m 59s"],
    [0, "00h 00m 00s"],
    [86_399, "23h 59m 59s"],
    [86_400 * 2 + 3 * 3600 + 10 * 60 + 5, "2d 03h 10m"]
  ])("%i seconds → %s", (seconds, text) => expect(countdownText(seconds)).toBe(text));
});
