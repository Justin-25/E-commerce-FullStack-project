import type { Page, Request, Route } from "@playwright/test";
import { categories, fakeApi, json, user } from "./fakeApi";

// "Open your store" for the end-to-end tests: a fake server that keeps state and follows the API's rules
// (backend onboarding.service.ts, seller.schemas.ts, seller.routes.ts), plus a fake Cloudinary that records the files
// sent to it. Shapes come from openapi.yaml (SellerOnboarding, UploadTicket).

export const err = (code: string, message: string, more: object = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
const CLOUDINARY_UPLOAD = "https://api.cloudinary.com/v1_1/e2e/image/upload";
/** A 1×1 PNG for logo pictures from Cloudinary's delivery address. */
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

type Status = "DRAFT" | "PENDING" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED" | "SUSPENDED";
type DocType = "GOV_ID" | "DTI_CERT" | "SEC_CERT" | "BIR_2303";
export type FakeDocument = { id: string; type: DocType; format: string | null; bytes: number | null; status: "PENDING" | "VERIFIED" | "REJECTED"; createdAt: string };
export type FakeStore = {
  id: string;
  name: string;
  slug: string;
  status: Status;
  category: { slug: string; name: string } | null;
  description: string | null;
  shipsFrom: string | null;
  logoUrl: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  verification: { businessType: "INDIVIDUAL" | "REGISTERED_BUSINESS"; legalName: string | null; registrationNo: string | null; tinLast3: string | null };
  documents: FakeDocument[];
  payoutAccount: { method: "GCASH" | "BANK"; bankName: string | null; accountName: string; last4: string; verifiedAt: string | null } | null;
  review: { status: "CHANGES_REQUESTED" | "REJECTED"; note: string; reviewedAt: string | null } | null;
  suspension: { at: string | null; reason: string | null; until: string | null } | null;
};

let ids = 0;
const uuid = () => `0193b2c4-0000-7000-8000-${String(++ids).padStart(12, "0")}`;
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Step 1 saved only (a brand-new draft). */
export function draftStore(more: Partial<FakeStore> = {}): FakeStore {
  return {
    id: "0193b2c4-0000-7000-8000-00000000a001",
    name: "SoundCraft Audio",
    slug: "soundcraft-audio",
    status: "DRAFT",
    category: { slug: "electronics", name: "Electronics" },
    description: "Speakers, earbuds and turntables, tested in our Quezon City studio.",
    shipsFrom: "Quezon City",
    logoUrl: null,
    submittedAt: null,
    approvedAt: null,
    verification: { businessType: "INDIVIDUAL", legalName: null, registrationNo: null, tinLast3: null },
    documents: [],
    payoutAccount: null,
    review: null,
    suspension: null,
    ...more
  };
}
export const doc = (type: DocType, format = "pdf", bytes = 860_000, status: FakeDocument["status"] = "PENDING"): FakeDocument => ({ id: uuid(), type, format, bytes, status, createdAt: "2026-12-10T02:00:00.000Z" });
/** Every step done: ready to submit. */
export function readyStore(more: Partial<FakeStore> = {}): FakeStore {
  return draftStore({
    verification: { businessType: "REGISTERED_BUSINESS", legalName: "SoundCraft Audio Trading", registrationNo: "DTI-3810-2219", tinLast3: "000" },
    documents: [doc("GOV_ID", "jpg", 1_258_291), doc("DTI_CERT")],
    payoutAccount: { method: "GCASH", bankName: null, accountName: "Maria Santos", last4: "4567", verifiedAt: null },
    ...more
  });
}

/** GET /seller/store's answer for this state (the API's view(): steps, missing, canSubmit). */
export function onboarding(twoFactorEnabled: boolean, store: FakeStore | null) {
  if (!store) {
    return {
      twoFactorEnabled,
      store: null,
      steps: { storeDetails: false, verification: false, payoutAccount: false },
      missing: [...(twoFactorEnabled ? [] : ["two_factor"]), "store_details", "verification", "gov_id", "payout_account"],
      canSubmit: false
    };
  }
  const business = store.verification.businessType === "REGISTERED_BUSINESS";
  const types = new Set(store.documents.map((d) => d.type));
  const details = Boolean(store.category && store.shipsFrom);
  const v = store.verification;
  const legal = Boolean(v.legalName && v.tinLast3 && (!business || v.registrationNo));
  const missing = [
    ...(twoFactorEnabled ? [] : ["two_factor"]),
    ...(details ? [] : ["store_details"]),
    ...(legal ? [] : ["verification"]),
    ...(types.has("GOV_ID") ? [] : ["gov_id"]),
    ...(business && !types.has("DTI_CERT") && !types.has("SEC_CERT") ? ["business_certificate"] : []),
    ...(store.payoutAccount ? [] : ["payout_account"])
  ];
  return {
    twoFactorEnabled,
    store: structuredClone(store),
    steps: { storeDetails: details, verification: legal && !missing.includes("gov_id") && !missing.includes("business_certificate"), payoutAccount: Boolean(store.payoutAccount) },
    missing,
    canSubmit: missing.length === 0 && (store.status === "DRAFT" || store.status === "CHANGES_REQUESTED")
  };
}

/** The parts of a multipart/form-data body: each field's name, and for a file its name and size in bytes. */
function formParts(req: Request) {
  const type = req.headers()["content-type"] ?? "";
  const boundary = /boundary=(.+)$/.exec(type)?.[1];
  const body = req.postDataBuffer()?.toString("latin1") ?? "";
  if (!boundary) return [];
  return body
    .split(`--${boundary}`)
    .slice(1, -1)
    .map((part) => {
      const split = part.indexOf("\r\n\r\n");
      const head = part.slice(0, split);
      const content = part.slice(split + 4, -2); // the part ends with \r\n
      return { name: /name="([^"]*)"/.exec(head)?.[1] ?? "", filename: /filename="([^"]*)"/.exec(head)?.[1] ?? null, value: content, bytes: content.length };
    });
}

type Options = {
  twoFactorEnabled?: boolean;
  role?: "CUSTOMER" | "SELLER" | "ADMIN";
  store?: FakeStore | null;
  /** POST /seller/uploads answers: a ticket, 429 (30 an hour) or 503 (storage down). */
  tickets?: "ok" | "rate_limited" | "unavailable";
  /** What Cloudinary answers to the upload. */
  cloudinary?: "ok" | "fail";
  /** "Confirm it's you" done in the last 10 minutes. */
  confirmed?: boolean;
};

export async function fakeSeller(page: Page, options: Options = {}) {
  const s = {
    twoFactor: options.twoFactorEnabled ?? true,
    role: options.role ?? "CUSTOMER",
    store: options.store === undefined ? null : options.store,
    tickets: options.tickets ?? "ok",
    cloudinary: options.cloudinary ?? "ok",
    confirmed: options.confirmed ?? false,
    /** The changes sent (METHOD path), in order. */
    writes: [] as string[],
    bodies: {} as Record<string, Record<string, unknown>[]>,
    /** Files Cloudinary received: the ticket's public_id, the file's name and size. */
    uploads: [] as { publicId: string; filename: string; bytes: number }[],
    refreshes: 0,
    ticketCount: 0,
    /** While true, Cloudinary doesn't answer yet (a photo still uploading); `finishUploads()` lets them through. */
    holdUploads: false,
    held: [] as (() => void)[]
  };
  const view = () => onboarding(s.twoFactor, s.store);
  const me = () => ({ ...user(s.role), twoFactorEnabled: s.twoFactor });
  const write = (method: string, path: string, answer: (r: Route, body: Record<string, unknown>) => unknown) => ({
    [`${method} ${path}`]: (r: Route) => {
      const body = (r.request().postDataJSON() ?? {}) as Record<string, unknown>;
      s.writes.push(`${method} ${path}`);
      (s.bodies[`${method} ${path}`] ??= []).push(body);
      return answer(r, body);
    }
  });
  const canEdit = (r: Route) => {
    if (s.role === "ADMIN") return json(r, 403, err("FORBIDDEN", "Admin accounts can't open a store.", { details: { reason: "admin_account" } }));
    if (!s.twoFactor) return json(r, 403, err("FORBIDDEN", "Turn on two-step verification before opening a store.", { details: { reason: "two_factor_required" } }));
    if (s.store?.status === "SUSPENDED") return json(r, 403, err("FORBIDDEN", "This store is suspended. Contact Vendora support.", { details: { reason: "store_suspended" } }));
    if (s.store?.status === "REJECTED") return json(r, 403, err("FORBIDDEN", "This application was rejected.", { details: { reason: "store_rejected" } }));
    return null;
  };
  const noStore = (r: Route) => (s.store ? null : json(r, 404, err("NOT_FOUND", "Save your store details first.")));
  const legalLocked = (r: Route) =>
    s.store && s.store.status !== "DRAFT" && s.store.status !== "CHANGES_REQUESTED"
      ? json(r, 409, err("CONFLICT", "Your business details can't be changed after submitting. Contact Vendora support if something is wrong.", { details: { reason: "store_submitted" } }))
      : null;
  const fileOf = (publicId: string) => s.uploads.find((u) => u.publicId === publicId);

  const calls = await fakeApi(page, {
    signedInAs: s.role,
    extra: {
      "GET /api/v1/auth/me": (r) => json(r, 200, { user: me() }),
      ...write("POST", "/api/v1/auth/refresh", (r) => {
        s.refreshes++;
        return json(r, 200, { user: me() });
      }),
      "GET /api/v1/seller/store": (r) => json(r, 200, view()),
      ...write("PUT", "/api/v1/seller/store", (r, b) => {
        const no = canEdit(r);
        if (no) return no;
        const name = String(b.name ?? "").trim();
        if (name.toLowerCase() === "taken store") {
          const message = "This store name is taken. Please choose another.";
          return json(r, 409, err("CONFLICT", message, { details: { reason: "name_taken" }, fields: [{ path: "name", message }] }));
        }
        if (s.store && s.store.status !== "DRAFT" && name !== s.store.name) {
          const message = "Your store name can't be changed after submitting. Contact Vendora support to rename it.";
          return json(r, 409, err("CONFLICT", message, { details: { reason: "name_locked" }, fields: [{ path: "name", message }] }));
        }
        const category = categories.find((c) => c.slug === b.category);
        if (!category) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "category", message: "Choose what your store sells" }] }));
        const fields = { name, slug: slugOf(name), category: { slug: category.slug, name: category.name }, description: (b.description as string | null) ?? null, shipsFrom: String(b.shipsFrom) };
        s.store = s.store ? { ...s.store, ...fields } : { ...draftStore(), ...fields, logoUrl: null };
        return json(r, 200, view());
      }),
      ...write("PUT", "/api/v1/seller/store/logo", (r, b) => {
        const no = canEdit(r) ?? noStore(r);
        if (no) return no;
        if (!fileOf(String(b.publicId))) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "publicId", message: "Upload the file first" }] }));
        s.store!.logoUrl = `https://res.cloudinary.com/e2e/image/upload/${String(b.publicId)}.png`;
        return json(r, 200, view());
      }),
      ...write("DELETE", "/api/v1/seller/store/logo", (r) => {
        const no = canEdit(r) ?? noStore(r);
        if (no) return no;
        s.store!.logoUrl = null;
        return json(r, 200, view());
      }),
      ...write("PUT", "/api/v1/seller/store/verification", (r, b) => {
        const no = canEdit(r) ?? noStore(r) ?? legalLocked(r);
        if (no) return no;
        const tin = String(b.tin ?? "").replace(/[\s-]/g, "");
        if (!/^(\d{9}|\d{12}|\d{14})$/.test(tin)) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "tin", message: "Enter your 9- to 14-digit TIN, like 123-456-789-000" }] }));
        const business = b.businessType === "REGISTERED_BUSINESS";
        s.store!.verification = {
          businessType: business ? "REGISTERED_BUSINESS" : "INDIVIDUAL",
          legalName: String(b.legalName),
          registrationNo: business ? String(b.registrationNo).toUpperCase() : null,
          tinLast3: tin.slice(-3)
        };
        return json(r, 200, view());
      }),
      ...write("POST", "/api/v1/seller/store/documents", (r, b) => {
        const no = canEdit(r) ?? noStore(r) ?? legalLocked(r);
        if (no) return no;
        const file = fileOf(String(b.publicId));
        if (!file) return json(r, 400, err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path: "publicId", message: "Upload the file first" }] }));
        if (s.store!.documents.length >= 10) return json(r, 409, err("CONFLICT", "You can upload up to 10 documents. Remove one first.", { details: { reason: "too_many_documents" } }));
        const format = /\.([a-z]+)$/i.exec(file.filename)?.[1]?.toLowerCase().replace("jpeg", "jpg") ?? null;
        s.store!.documents.push({ ...doc(b.type as DocType, format ?? "pdf", file.bytes), format });
        return json(r, 200, view());
      }),
      ...write("PUT", "/api/v1/seller/store/payout-account", (r, b) => {
        const no = canEdit(r) ?? noStore(r);
        if (no) return no;
        const isChange = s.store!.payoutAccount !== null && s.store!.status !== "DRAFT";
        if (isChange && !s.confirmed) return json(r, 403, err("REAUTH_REQUIRED", "Please confirm it's you to continue."));
        const number = String(b.accountNumber).replace(/[\s-]/g, "");
        s.store!.payoutAccount = { method: b.method as "GCASH" | "BANK", bankName: b.method === "BANK" ? String(b.bankName) : null, accountName: String(b.accountName), last4: number.slice(-4), verifiedAt: null };
        return json(r, 200, view());
      }),
      ...write("POST", "/api/v1/seller/store/submit", (r) => {
        const no = canEdit(r) ?? noStore(r);
        if (no) return no;
        const before = view();
        if (s.store!.status === "PENDING" || s.store!.status === "APPROVED") return json(r, 200, { ...before, refreshSession: true });
        if (before.missing.length) return json(r, 409, err("CONFLICT", "Some steps aren't finished yet.", { details: { reason: "incomplete", missing: before.missing.join(",") } }));
        s.store = { ...s.store!, status: "PENDING", submittedAt: "2026-12-10T03:00:00.000Z", review: null };
        s.role = "SELLER";
        return json(r, 200, { ...view(), refreshSession: true });
      }),
      ...write("POST", "/api/v1/seller/uploads", (r, b) => {
        const no = canEdit(r);
        if (no) return no;
        if (s.tickets === "rate_limited") return json(r, 429, err("RATE_LIMITED", "Too many uploads in the last hour. Please try again later."));
        if (s.tickets === "unavailable") return json(r, 503, err("SERVICE_UNAVAILABLE", "Uploads aren't available right now. Please try again in a few minutes."));
        // Logos and product photos are public pictures (5 MB); documents are private (10 MB, PDFs too).
        const picture = b.purpose === "store_logo" || b.purpose === "product_photo";
        const folder = b.purpose === "store_logo" ? "store-logos" : b.purpose === "product_photo" ? "products" : "store-documents";
        const publicId = `vendora/${folder}/u1/e2e${++s.ticketCount}`;
        return json(r, 200, {
          upload: {
            url: CLOUDINARY_UPLOAD,
            fields: { api_key: "e2e-key", timestamp: "1765335600", public_id: publicId, type: picture ? "upload" : "authenticated", allowed_formats: picture ? "jpg,png,webp" : "jpg,png,pdf", overwrite: "false", signature: "e2e-signature" },
            publicId,
            allowedFormats: picture ? ["jpg", "png", "webp"] : ["jpg", "png", "pdf"],
            maxBytes: (picture ? 5 : 10) * 1024 * 1024,
            expiresAt: "2026-12-10T04:00:00.000Z"
          }
        });
      }),
      // "Confirm it's you" (useConfirmItsYou): the password "right password".
      "GET /api/v1/auth/confirm": (r) => json(r, 200, { method: "password", confirmed: s.confirmed, expiresInSeconds: s.confirmed ? 500 : 0 }),
      ...write("POST", "/api/v1/auth/confirm", (r, b) => {
        if (b.password !== "right password") return json(r, 400, err("VALIDATION_ERROR", "Check the form.", { fields: [{ path: "password", message: "That's not your password." }] }));
        s.confirmed = true;
        return json(r, 200, { confirmed: true, expiresInSeconds: 600 });
      }),
      // Two-step set-up (TwoStepPage), for "turn it on first, then come back".
      ...write("POST", "/api/v1/auth/2fa/setup", (r) =>
        s.confirmed ? json(r, 200, { otpauthUri: "otpauth://totp/Vendora:maria?secret=JBSWY3DPEHPK3PXP&issuer=Vendora", manualKey: "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP" }) : json(r, 403, err("REAUTH_REQUIRED", "Please confirm it's you to continue."))
      ),
      ...write("POST", "/api/v1/auth/2fa/enable", (r, b) => {
        if (b.code !== "482917") return json(r, 400, err("INVALID_CODE", "That code isn't right."));
        s.twoFactor = true;
        return json(r, 200, { backupCodes: Array.from({ length: 10 }, (_, i) => `k${i}mz-4hx2p`) });
      })
    }
  });

  // A document's own address (DELETE /seller/store/documents/{id}): added after fakeApi, so it's asked first.
  await page.route("**/api/v1/seller/store/documents/*", (r) => {
    if (r.request().method() !== "DELETE") return r.fallback();
    const id = new URL(r.request().url()).pathname.split("/").pop()!;
    s.writes.push("DELETE /api/v1/seller/store/documents/{id}");
    const no = canEdit(r) ?? noStore(r) ?? legalLocked(r);
    if (no) return no;
    if (!s.store!.documents.some((d) => d.id === id)) return json(r, 404, err("NOT_FOUND", "This document doesn't exist."));
    s.store!.documents = s.store!.documents.filter((d) => d.id !== id);
    return json(r, 200, view());
  });
  // Cloudinary: the upload (the browser posts the signed fields and the file), and logo pictures.
  await page.route("https://api.cloudinary.com/**", async (r) => {
    if (s.holdUploads) await new Promise<void>((done) => s.held.push(done));
    const parts = formParts(r.request());
    const file = parts.find((p) => p.filename !== null);
    const publicId = parts.find((p) => p.name === "public_id")?.value ?? "";
    s.writes.push("POST cloudinary");
    if (s.cloudinary === "fail" || !file) return json(r, 400, { error: { message: "Invalid image file" } });
    s.uploads.push({ publicId, filename: file.filename!, bytes: file.bytes });
    return json(r, 200, { public_id: publicId, format: /\.([a-z]+)$/i.exec(file.filename!)?.[1] ?? "", bytes: file.bytes });
  });
  await page.route("https://res.cloudinary.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  const finishUploads = () => {
    s.holdUploads = false;
    s.held.splice(0).forEach((done) => done());
  };
  return { s, calls, view, finishUploads };
}

/** A file to choose in a file picker, `bytes` long. */
export const file = (name: string, mimeType: string, bytes = 2048) => ({ name, mimeType, buffer: Buffer.alloc(bytes, 7) });
