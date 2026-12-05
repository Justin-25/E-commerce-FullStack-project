import { describe, expect, it } from "vitest";
import { pageItems } from "./pageItems";

describe("page numbers", () => {
  it("shows Figma's 1 2 3 … 42 and the pages around the current one", () => {
    expect(pageItems(1, 42)).toEqual([1, 2, 3, "gap", 42]);
    expect(pageItems(10, 42)).toEqual([1, "gap", 9, 10, 11, "gap", 42]);
    expect(pageItems(42, 42)).toEqual([1, "gap", 40, 41, 42]);
    expect(pageItems(4, 42)).toEqual([1, 2, 3, 4, 5, "gap", 42]);
    expect(pageItems(2, 2)).toEqual([1, 2]);
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(1, 0)).toEqual([]);
  });
});
