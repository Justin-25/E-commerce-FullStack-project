import { ApiError, api, unwrap } from "@/api/client";

/**
 * Uploads (store logo, verification documents, and product photos in F6b) go straight from the browser to Cloudinary,
 * never through our API, which only hands out a one-time permission for ONE file:
 *
 *   1. POST /seller/uploads { purpose } → a ticket: Cloudinary's address, signed fields, the file's future publicId.
 *   2. The browser POSTs the file with those fields to Cloudinary. The signature fixes the place and the formats, so a
 *      changed field or a file already there is refused by Cloudinary itself.
 *   3. The page sends the publicId to the API (logo, documents, product), which checks the file with Cloudinary
 *      (its real format and size) before keeping it.
 *
 * The site's Content-Security-Policy allows this one outside address (connect-src https://api.cloudinary.com).
 */
export type UploadPurpose = "store_logo" | "store_document" | "product_photo";
export type UploadRule = { formats: string[]; maxBytes: number };

const MB = 1024 * 1024;
/**
 * The API's own rules (backend seller.schemas.ts UPLOAD_RULES), checked here first: a wrong file is turned away at
 * once, without using one of the hour's tickets (30 for logos and documents). The ticket repeats them, and wins.
 */
export const UPLOAD_RULES: Record<UploadPurpose, UploadRule> = {
  store_logo: { formats: ["jpg", "png", "webp"], maxBytes: 5 * MB },
  store_document: { formats: ["jpg", "png", "pdf"], maxBytes: 10 * MB },
  product_photo: { formats: ["jpg", "png", "webp"], maxBytes: 5 * MB }
};

const BY_TYPE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
const BY_EXTENSION: Record<string, string> = { jpg: "jpg", jpeg: "jpg", png: "png", webp: "webp", pdf: "pdf" };

/** "jpg", "png", "webp" or "pdf" from the browser's file type (the name only when the browser doesn't know the type). */
export function fileFormat(file: { name: string; type: string }): string | null {
  if (file.type) return BY_TYPE[file.type] ?? null;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  return extension ? (BY_EXTENSION[extension] ?? null) : null;
}

const NAMES: Record<string, string> = { jpg: "JPG", png: "PNG", webp: "WebP", pdf: "PDF" };
/** ["jpg", "png", "pdf"] → "JPG, PNG or PDF". */
export function formatList(formats: string[]): string {
  const names = formats.map((f) => NAMES[f] ?? f.toUpperCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "");
}

/** 860000 → "840 KB", 1258291 → "1.2 MB", 10485760 → "10 MB" (1 MB = 1,024 KB, like the limits). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(Math.round((bytes / MB) * 10) / 10).toString()} MB`;
}

/** Why this file can't be uploaded, in words for the page, or null when it can. */
export function fileProblem(file: { name: string; type: string; size: number }, rule: UploadRule): string | null {
  const format = fileFormat(file);
  if (!format || !rule.formats.includes(format)) return `Choose a ${formatList(rule.formats)} file.`;
  if (file.size === 0) return "This file is empty. Choose another one.";
  if (file.size > rule.maxBytes) {
    const size = formatBytes(file.size);
    const limit = formatBytes(rule.maxBytes);
    return size === limit ? `This file is just over the ${limit} limit.` : `This file is ${size}. The limit is ${limit}.`;
  }
  return null;
}

/** A refused or unfinished upload, with the words to show next to it. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

/** The message for an upload or a save that failed: the API's own words (rate limit, storage down…) or ours. */
export const uploadProblem = (err: unknown): string =>
  err instanceof UploadError || err instanceof ApiError ? err.message : "Something went wrong. Please try again.";

/**
 * Uploads one file to Cloudinary with a fresh ticket and gives back its publicId (for the API's logo, document or
 * product endpoints). Throws UploadError (wrong file, upload failed) or ApiError (no ticket: 429, 503…).
 */
export async function uploadFile(purpose: UploadPurpose, file: File): Promise<string> {
  const early = fileProblem(file, UPLOAD_RULES[purpose]);
  if (early) throw new UploadError(early);
  const { upload } = await unwrap(api.POST("/api/v1/seller/uploads", { body: { purpose } }));
  const late = fileProblem(file, { formats: upload.allowedFormats, maxBytes: upload.maxBytes });
  if (late) throw new UploadError(late);

  const form = new FormData();
  for (const [key, value] of Object.entries(upload.fields)) form.append(key, value);
  form.append("file", file);
  let res: Response;
  try {
    // Not apiFetch: no sign-in cookie or CSRF token goes to another website.
    res = await fetch(upload.url, { method: "POST", body: form, credentials: "omit" });
  } catch {
    throw new UploadError("The upload didn't finish. Check your connection and try again.");
  }
  if (!res.ok) throw new UploadError("We couldn't upload this file. Try again, or choose a different file.");
  return upload.publicId;
}
