// Images exported from Figma → small WebP files for the website (frontend F1b).
//
//   npm run images
//
// Reads every .jpg/.png in design/exports/ (the raw exports from the Vendora builder plugin's "Export images" button;
// git-ignored, they're big) and writes public/images/<name>.webp at the same size, quality 80. Product photos
// ("product-<name>") go to public/images/products/<name>.webp, the address the demo data uses, at most 1200 px on
// their longer side (a product page shows them at up to about 600 px, so that's sharp on 2× screens). The encoding is done by
// the Chromium that Playwright already installs, so there's no extra image library. Prints before/after sizes.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "design", "exports");
const OUT = join(root, "public", "images");
const QUALITY = 0.8;
const PRODUCT_MAX = 1200;

let files = [];
try {
  files = readdirSync(SRC).filter((f) => /\.(jpe?g|png)$/i.test(f));
} catch {
  // no exports folder yet
}
if (!files.length) {
  console.error(`No .jpg/.png files in ${SRC}. Export them from Figma (Vendora builder → Export images) first.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const f of files) {
    const bytes = readFileSync(join(SRC, f));
    const mime = /\.png$/i.test(f) ? "image/png" : "image/jpeg";
    const result = await page.evaluate(
      async ({ src, quality, max }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/webp", quality);
        if (!url.startsWith("data:image/webp")) throw new Error("this browser can't encode WebP");
        return { w: canvas.width, h: canvas.height, data: url.slice(url.indexOf(",") + 1) };
      },
      { src: `data:${mime};base64,${bytes.toString("base64")}`, quality: QUALITY, max: /^product-/.test(f) ? PRODUCT_MAX : Infinity }
    );
    const base = basename(f, extname(f));
    const name = base.startsWith("product-") ? `products/${base.slice("product-".length)}.webp` : `${base}.webp`;
    mkdirSync(dirname(join(OUT, name)), { recursive: true });
    writeFileSync(join(OUT, name), Buffer.from(result.data, "base64"));
    const kb = (n) => `${Math.round(n / 1024)} KB`;
    console.log(`${f} (${kb(bytes.length)}) → public/images/${name} (${kb(statSync(join(OUT, name)).size)}, ${result.w}×${result.h})`);
  }
} finally {
  await browser.close();
}
