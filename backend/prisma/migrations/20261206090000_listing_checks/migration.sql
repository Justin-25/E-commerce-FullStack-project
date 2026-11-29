-- Milestone 8c: Vendora AI checks published listings. One row per listing (the latest result and what waits to be
-- checked); a risky result opens an AI flag in product_flags (source AI) for Moderation, who decide as with reports.
-- CreateEnum
CREATE TYPE "ListingCheckStatus" AS ENUM ('QUEUED', 'CHECKING', 'IDLE');

-- CreateTable
CREATE TABLE "listing_checks" (
    "productId" UUID NOT NULL,
    "status" "ListingCheckStatus" NOT NULL DEFAULT 'QUEUED',
    "fingerprint" CHAR(64) NOT NULL,
    "queuedAt" TIMESTAMPTZ(3) NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastError" VARCHAR(200),
    "checkedFingerprint" CHAR(64),
    "checkedAt" TIMESTAMPTZ(3),
    "riskScore" INTEGER,
    "reason" VARCHAR(20),
    "note" VARCHAR(600),
    "quotes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "declined" BOOLEAN NOT NULL DEFAULT false,
    "withPhoto" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(64),
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "listing_checks_pkey" PRIMARY KEY ("productId")
);

-- CreateIndex
CREATE INDEX "listing_checks_status_dueAt_idx" ON "listing_checks"("status", "dueAt");

-- AddForeignKey
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Fingerprints are sha256 in hex.
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_fingerprint_chk" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$' AND ("checkedFingerprint" IS NULL OR "checkedFingerprint" ~ '^[0-9a-f]{64}$'));
-- A check being run says until when (a crashed one is taken again after that).
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_checking_chk" CHECK ("status" <> 'CHECKING' OR "lockedUntil" IS NOT NULL);
-- A finished check says when and of what, and has a score, unless Claude declined to read the listing (then none).
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_result_chk" CHECK (("checkedAt" IS NULL) = ("checkedFingerprint" IS NULL) AND ("checkedAt" IS NULL OR "declined" OR "riskScore" IS NOT NULL) AND (NOT "declined" OR "riskScore" IS NULL));
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_risk_chk" CHECK ("riskScore" IS NULL OR "riskScore" BETWEEN 0 AND 100);
-- The report form's reasons, or NONE (nothing wrong).
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_reason_chk" CHECK ("reason" IS NULL OR "reason" IN ('COUNTERFEIT', 'MISLEADING', 'PROHIBITED', 'MISSING_PERMIT', 'OFFENSIVE', 'OTHER', 'NONE'));
ALTER TABLE "listing_checks" ADD CONSTRAINT "listing_checks_counts_chk" CHECK ("attempts" >= 0 AND "costMicroUsd" >= 0 AND "quotes" IS NOT NULL AND cardinality("quotes") <= 3);

-- An AI flag has no reporter or order, one of the report reasons (or AI_DECLINED: Claude wouldn't read it), and a
-- score unless declined; buyer reports never have a score.
ALTER TABLE "product_flags" ADD CONSTRAINT "product_flags_ai_chk" CHECK ("source" <> 'AI' OR ("reporterId" IS NULL AND "orderId" IS NULL AND "reason" IN ('COUNTERFEIT', 'MISLEADING', 'PROHIBITED', 'MISSING_PERMIT', 'OFFENSIVE', 'OTHER', 'AI_DECLINED') AND ("riskScore" IS NOT NULL OR "reason" = 'AI_DECLINED')));
ALTER TABLE "product_flags" ADD CONSTRAINT "product_flags_score_source_chk" CHECK ("source" = 'AI' OR "riskScore" IS NULL);
-- At most one open AI flag per listing (a new check after an edit updates it).
CREATE UNIQUE INDEX "product_flags_one_open_ai" ON "product_flags"("productId") WHERE "status" = 'OPEN' AND "source" = 'AI';
