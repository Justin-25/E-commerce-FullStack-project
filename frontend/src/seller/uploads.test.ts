import { describe, expect, it } from "vitest";
import { fileFormat, fileProblem, formatBytes, formatList, UPLOAD_RULES } from "./uploads";

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("fileFormat", () => {
  it("reads the browser's file type", () => {
    expect(fileFormat(file("id.jpeg", "image/jpeg"))).toBe("jpg");
    expect(fileFormat(file("logo.png", "image/png"))).toBe("png");
    expect(fileFormat(file("logo.webp", "image/webp"))).toBe("webp");
    expect(fileFormat(file("dti.pdf", "application/pdf"))).toBe("pdf");
  });
  it("trusts a known type over the name, so a renamed file isn't let through", () => {
    expect(fileFormat(file("photo.jpg", "image/heic"))).toBeNull();
    expect(fileFormat(file("anim.png", "image/gif"))).toBeNull();
  });
  it("uses the name only when the browser doesn't know the type", () => {
    expect(fileFormat(file("ID.JPG", ""))).toBe("jpg");
    expect(fileFormat(file("scan.Pdf", ""))).toBe("pdf");
    expect(fileFormat(file("notes.txt", ""))).toBeNull();
    expect(fileFormat(file("no-extension", ""))).toBeNull();
  });
});

describe("formatList and formatBytes", () => {
  it("names the formats like a sentence", () => {
    expect(formatList(["jpg", "png", "pdf"])).toBe("JPG, PNG or PDF");
    expect(formatList(["jpg", "png", "webp"])).toBe("JPG, PNG or WebP");
    expect(formatList(["pdf"])).toBe("PDF");
  });
  it("gives sizes in B, KB and MB (1 MB = 1,024 KB, like the limits)", () => {
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(860_000)).toBe("840 KB");
    expect(formatBytes(1_258_291)).toBe("1.2 MB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
  });
});

describe("fileProblem", () => {
  const docs = UPLOAD_RULES.store_document;
  const logo = UPLOAD_RULES.store_logo;
  it("accepts the allowed formats up to the limit", () => {
    expect(fileProblem(file("id.pdf", "application/pdf", docs.maxBytes), docs)).toBeNull();
    expect(fileProblem(file("logo.webp", "image/webp", 2000), logo)).toBeNull();
  });
  it("turns away other formats, naming the allowed ones", () => {
    expect(fileProblem(file("logo.pdf", "application/pdf"), logo)).toBe("Choose a JPG, PNG or WebP file.");
    expect(fileProblem(file("id.webp", "image/webp"), docs)).toBe("Choose a JPG, PNG or PDF file.");
  });
  it("turns away empty and too-large files, with both sizes", () => {
    expect(fileProblem(file("id.png", "image/png", 0), docs)).toBe("This file is empty. Choose another one.");
    // Rounded, it would read "10 MB" like the limit: said differently.
    expect(fileProblem(file("id.png", "image/png", docs.maxBytes + 1), docs)).toBe("This file is just over the 10 MB limit.");
    expect(fileProblem(file("id.png", "image/png", 13 * 1024 * 1024), docs)).toBe("This file is 13 MB. The limit is 10 MB.");
  });
});
