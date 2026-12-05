import { describe, expect, it } from "vitest";
import { SQUARE_PHOTO } from "./photo";

// Every component's source, to check how its photos are sized (Vite reads the files as text).
const sources = import.meta.glob(["/src/**/*.tsx", "!/src/**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const images = Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/<img\b[\s\S]*?\/>/g)].map((m) => ({ file, tag: m[0] })));

describe("photos (Safari 17 grid bug)", () => {
  it("the shared square photo takes its height from its own aspect ratio", () => {
    expect(SQUARE_PHOTO.split(" ")).toEqual(expect.arrayContaining(["block", "aspect-square", "h-auto", "w-full", "object-cover"]));
  });

  it("no photo is 100% as tall as its box (Safari 17 then draws grid rows on top of each other)", () => {
    expect(images.length).toBeGreaterThanOrEqual(7); // the check really found the photos
    const filling = images.filter(({ tag }) => /\b(size-full|h-full)\b|h-\[100%\]/.test(tag)).map(({ file }) => file);
    expect(filling).toEqual([]);
  });
});
