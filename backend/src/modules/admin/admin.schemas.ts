import { z } from "zod";
import { MAX_PAGE } from "../catalog/catalog.schemas.js";
import { storeDetailsSchema } from "../seller/seller.schemas.js";

export const APPLICATION_TABS = ["pending", "changes_requested", "rejected", "approved"] as const;
export type ApplicationTab = (typeof APPLICATION_TABS)[number];
export const ADMIN_PAGE_SIZE = 20;
/** Private documents open through a link that works this long. */
export const DOCUMENT_LINK_SECONDS = 5 * 60;

const search = z
  .string()
  .trim()
  .max(100, { error: "Search for at most 100 characters" })
  .optional()
  .transform((v) => v || undefined);
const page = z.coerce.number().int().min(1).max(MAX_PAGE, { error: `Only the first ${MAX_PAGE} pages are available` }).default(1);

/** Seller approvals: the queue (oldest first) and the other tabs. */
export const applicationListSchema = z.object({
  tab: z.enum(APPLICATION_TABS, { error: "Unknown tab" }).default("pending"),
  /** Store name, web address or the owner's email. */
  q: search,
  page
});

export const storeIdSchema = z.object({ storeId: z.uuid({ error: "Store not found" }) });
export const documentParamsSchema = z.object({ storeId: z.uuid({ error: "Store not found" }), documentId: z.uuid({ error: "Document not found" }) });

const note = z.string({ error: "Write a note for the seller" }).trim().min(10, { error: "Tell the seller what to change (10 characters or more)" }).max(1000, { error: "Use 1,000 characters or fewer" });

/** "Approve seller": an optional note for the seller. */
export const approveSchema = z.strictObject({
  note: z
    .string()
    .trim()
    .max(1000, { error: "Use 1,000 characters or fewer" })
    .optional()
    .transform((v) => v || null)
});
/** "Ask for changes" and "Reject": the note is required (it's what the seller reads). */
export const reviewNoteSchema = z.strictObject({ note });
/** "Verify": `changedAt` from the list says which account the admin checked, so a newer one is never verified unseen. */
export const verifyAccountSchema = z.strictObject({ changedAt: z.iso.datetime({ error: "Reload the list and check the account again" }) });

export type ApplicationListQuery = z.infer<typeof applicationListSchema>;

// --- Payouts & refunds (Finance, milestone 7b) ---

export const PAYOUT_TABS = ["in_progress", "failed", "paid"] as const;
export type PayoutTab = (typeof PAYOUT_TABS)[number];
export const REFUND_TABS = ["needs_person", "retrying", "sent"] as const;
export type RefundTab = (typeof REFUND_TABS)[number];

/** Payouts: in progress (oldest first, the ones to transfer), failed, paid. */
export const payoutListSchema = z.object({
  tab: z.enum(PAYOUT_TABS, { error: "Unknown tab" }).default("in_progress"),
  /** The payout's reference (PO-2026-1123-K4Q2) or the store's name. */
  q: search,
  page
});
/** Refunds: needing a person (oldest first), retrying, sent. */
export const refundListSchema = z.object({
  tab: z.enum(REFUND_TABS, { error: "Unknown tab" }).default("needs_person"),
  /** The order number (VD-21458) or the buyer's email. */
  q: search,
  page
});

export const payoutIdSchema = z.object({ payoutId: z.uuid({ error: "Payout not found" }) });
export const refundIdSchema = z.object({ refundId: z.uuid({ error: "Refund not found" }) });

/** A bank or GCash reference number as printed on the receipt: letters, digits, spaces and - / . # */
const transferReference = z
  .string({ error: "Enter the transfer's reference number" })
  .trim()
  .min(4, { error: "Enter the transfer's reference number (4 characters or more)" })
  .max(100, { error: "Use 100 characters or fewer" })
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ./#-]*$/, { error: "Use letters, numbers, spaces and - / . # only" });

/** "Mark paid": the transfer's reference, shown to the seller. */
export const markPaidSchema = z.strictObject({ transferReference });
/** "Mark failed": why (the seller reads it). */
export const markFailedSchema = z.strictObject({
  reason: z.string({ error: "Say why the transfer failed" }).trim().min(10, { error: "Say why the transfer failed (10 characters or more)" }).max(255, { error: "Use 255 characters or fewer" })
});
/** "Mark as refunded": a refund made in PayMongo's dashboard (its id, checked with PayMongo), or another transfer. */
export const markRefundedSchema = z.discriminatedUnion(
  "via",
  [
    z.strictObject({
      via: z.literal("PAYMONGO_DASHBOARD"),
      providerRefundId: z.string({ error: "Enter PayMongo's refund id" }).trim().regex(/^ref_[A-Za-z0-9_]{6,60}$/, { error: "PayMongo refund ids look like ref_ followed by letters and numbers" })
    }),
    z.strictObject({
      via: z.literal("OTHER_TRANSFER"),
      reference: transferReference,
      note: z
        .string()
        .trim()
        .max(255, { error: "Use 255 characters or fewer" })
        .optional()
        .transform((v) => v || null)
    })
  ],
  { error: "Choose how the refund was sent" }
);

// --- Users (Support, milestone 7c) ---

export const USER_TABS = ["all", "customers", "sellers", "admins", "locked_suspended"] as const;
export type UserTab = (typeof USER_TABS)[number];
/** Export CSV: at most this many accounts per file. */
export const USER_EXPORT_LIMIT = 5000;

/** Users: newest first; search by name or email. */
export const userListSchema = z.object({ tab: z.enum(USER_TABS, { error: "Unknown tab" }).default("all"), q: search, page });
export const userExportSchema = z.strictObject({ tab: z.enum(USER_TABS, { error: "Unknown tab" }).default("all"), q: search });
export const userIdSchema = z.object({ userId: z.uuid({ error: "User not found" }) });
/** "Suspend account": the reason is emailed to the person. */
export const suspendUserSchema = z.strictObject({
  reason: z.string({ error: "Say why (the person is told)" }).trim().min(10, { error: "Say why (10 characters or more; the person is told)" }).max(500, { error: "Use 500 characters or fewer" })
});
/** "Reset two-step verification": how Support checked who the person is. */
export const twoFactorResetRequestSchema = z.strictObject({
  identityCheck: z
    .string({ error: "Write how you checked who they are" })
    .trim()
    .min(10, { error: "Write how you checked who they are (10 characters or more)" })
    .max(500, { error: "Use 500 characters or fewer" })
});

// --- Stores (Support) and the audit log (every admin), milestone 7c-2 ---

export const STORE_TABS = ["live", "suspended", "all"] as const;
export type StoreTab = (typeof STORE_TABS)[number];
/** Live and suspended stores (applications stay on Seller approvals); search by store name, address, or the owner's name or email. */
export const storeListSchema = z.object({ tab: z.enum(STORE_TABS, { error: "Unknown tab" }).default("all"), q: search, page });
/** "Suspend store": the seller sees the reason. */
export const suspendStoreSchema = z.strictObject({
  reason: z.string({ error: "Say why (the seller is told)" }).trim().min(10, { error: "Say why (10 characters or more; the seller is told)" }).max(500, { error: "Use 500 characters or fewer" })
});
/** "Rename store": the same rules as a seller's own store name. */
export const renameStoreSchema = z.strictObject({ name: storeDetailsSchema.shape.name });

export const AUDIT_AREAS = ["stores", "users", "payouts", "refunds", "listings", "admins", "ai"] as const;
export type AuditArea = (typeof AUDIT_AREAS)[number];
export const AUDIT_PAGE_SIZE = 50;
const manilaDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Use a date like 2026-11-27" })
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00+08:00`)), { error: "Use a date like 2026-11-27" })
  .optional();
/** The audit log: newest first, by area, admin, record, and Philippine dates (inclusive). */
export const auditListSchema = z
  .object({
    area: z.enum(AUDIT_AREAS, { error: "Unknown area" }).optional(),
    actor: z.uuid({ error: "Unknown admin" }).optional(),
    target: z.uuid({ error: "Unknown record" }).optional(),
    from: manilaDate,
    to: manilaDate,
    page
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { error: "The start date is after the end date", path: ["from"] });

// --- Moderation (milestone 7d) ---

/** Open shoppers' reports, open AI flags (8c), and decided ones (both). */
export const MODERATION_TABS = ["open", "ai", "resolved"] as const;
export type ModerationTab = (typeof MODERATION_TABS)[number];
/** Listings with reports: open ones (most reports first), or decided ones (newest decision first); search by title or store. */
export const moderationListSchema = z.object({ tab: z.enum(MODERATION_TABS, { error: "Unknown tab" }).default("open"), q: search, page });
export const productIdSchema = z.object({ productId: z.uuid({ error: "Listing not found" }) });
const sellerReason = (what: string) =>
  z.string({ error: `Say why (the seller is told)` }).trim().min(10, { error: `Say why ${what} (10 characters or more; the seller is told)` }).max(500, { error: "Use 500 characters or fewer" });
/** "Keep listing": optionally with a warning (its reason is emailed to the seller). */
export const keepListingSchema = z.strictObject({ warning: sellerReason("you're warning the seller").optional().transform((v) => v ?? null) });
/** "Remove listing": why (the seller sees it), and whether it also counts as a warning. */
export const removeListingSchema = z.strictObject({ reason: sellerReason("it's removed"), warn: z.boolean().default(false) });
/** "Restore listing": comes back inactive; optionally withdraws the warning given with the removal. */
export const restoreListingSchema = z.strictObject({ withdrawWarning: z.boolean().default(false) });

export type ModerationListQuery = z.infer<typeof moderationListSchema>;
export type StoreListQuery = z.infer<typeof storeListSchema>;
export type AuditListQuery = z.infer<typeof auditListSchema>;
export type UserListQuery = z.infer<typeof userListSchema>;
export type PayoutListQuery = z.infer<typeof payoutListSchema>;
export type RefundListQuery = z.infer<typeof refundListSchema>;
