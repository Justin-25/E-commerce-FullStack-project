# Vendora database design (milestone 2, approved)

> Built in [`prisma/schema.prisma`](../prisma/schema.prisma), with the SQL in [`prisma/migrations`](../prisma/migrations).
>
> Small changes made while building, compared with the reviewed draft:
> - `orders.orderNumber` is an auto-increment number shown as `VD-` + number.
> - `seller_orders` gained the status `AWAITING_PAYMENT`, so sellers don't see unpaid orders.
> - `order_items` also stores `productId`.
> - `product_variants` also stores `storeId`, so a SKU can be unique per store.
> - `users.deletedAt` was added: accounts are anonymised, not deleted, because past orders must stay valid.
>
> The CHECK safety rules are listed at the end of the migration SQL.

PostgreSQL (Neon), accessed with Prisma. **31 tables in 5 areas (30 from milestone 2, plus `trusted_devices` added in milestone 3c), and 3 more for the AI assistant in milestone 8 (38 in all by milestone 8a, 39 with `listing_checks` in 8c, with the later additions listed below).** Short-lived security data (lockouts, rate limits, revoked tokens) lives in Redis, not here.
The diagrams use Mermaid: GitHub shows them as pictures, and in VS Code install the "Markdown Preview Mermaid Support" extension to see them.

## Ground rules

| Rule | Why |
|---|---|
| **Money is stored in centavos (whole numbers).** For example, ₱7,499 is stored as `749900`. | Decimal numbers can't represent some amounts exactly, so totals could be off by a centavo. Fees are rounded to the nearest peso, so the designs still show ₱500. |
| **IDs are UUID v7** (random, time-ordered). | IDs can't be guessed (no `/orders/1`, `/orders/2`, …) and new rows still sort by time. Shoppers see readable order numbers like `VD-21458`. These come from a counter that starts at 21000. The numbers are unique and increasing, but may skip a number when an order fails to save, which is normal in Postgres. |
| **Orders store copies (snapshots)** of the product name, price, photo and delivery address. | A receipt must not change when a seller edits a product later. |
| **Products are archived, never deleted.** | Old orders and reviews keep working. |
| **Secrets are only stored hashed or encrypted.** Passwords use Argon2id; refresh tokens are SHA-256 hashes; one-time codes and links are keyed hashes (HMAC-SHA256); tax IDs (TIN), payout account numbers and 2FA secrets are encrypted (AES-256-GCM). | A stolen database copy can't be used to log in or read private data (security checklist: "compromised database"). |
| **Every table has `createdAt`/`updatedAt`; foreign keys and filter columns have indexes.** | Fast lookups. After the first migration, the indexes will be checked in Postgres itself, because in Tooth Fairy one index silently failed to build. |

---

## 1 · Accounts & security

```mermaid
erDiagram
  users ||--o{ oauth_accounts : "signs in with"
  users ||--o{ sessions : "is signed in on"
  users ||--o{ auth_tokens : "receives"
  users ||--o{ backup_codes : "has"
  users ||--o{ trusted_devices : "skips 2FA on"
  users ||--o{ security_events : "history"
  users ||--o{ addresses : "ships to"
  users {
    uuid id PK
    string email UK "stored lowercase"
    datetime emailVerifiedAt "null = not verified"
    string passwordHash "Argon2id; null for Google-only"
    string name
    string phone "+63…"
    enum role "CUSTOMER | SELLER | ADMIN"
    enum adminRoles "SUPPORT, FINANCE, MODERATION (a list, admins only; 7a)"
    enum status "ACTIVE | SUSPENDED"
    datetime suspendedAt "with a reason and by whom (7c)"
    datetime passwordChangedAt "tokens issued before this are refused"
    string twoFactorSecret "AES-256-GCM, bound to the user id"
    datetime twoFactorEnabledAt "null = 2FA off (secret may be pending set-up)"
    datetime lastLoginAt
    bool priceDropEmails "one-click unsubscribe (6b)"
    datetime priceDropEmailedAt "one a day (6b)"
  }
  oauth_accounts {
    uuid id PK
    uuid userId FK
    enum provider "GOOGLE"
    string providerUserId "Google sub; unique with provider"
    string email "Connected as … (refreshed at sign-in)"
  }
  sessions {
    uuid id PK
    uuid userId FK
    string refreshTokenHash UK "SHA-256"
    uuid familyId "rotation chain: reuse of an old token revokes the chain"
    bool persistent "keep me signed in: 30 days, else ends with the browser"
    string userAgent
    string ipAddress
    string location "e.g. Manila, PH"
    datetime lastUsedAt
    datetime expiresAt
    datetime revokedAt
  }
  auth_tokens {
    uuid id PK
    uuid userId FK
    enum type "EMAIL_VERIFY | PASSWORD_RESET | EMAIL_CHANGE | REAUTH"
    string tokenHash UK "SHA-256"
    int attempts "max 5 wrong codes"
    datetime expiresAt "10 min code / 30 min link"
    datetime usedAt "single use"
  }
  backup_codes {
    uuid id PK
    uuid userId FK
    string codeHash "keyed hash (HMAC); 10 per user"
    datetime usedAt "single use"
  }
  trusted_devices {
    uuid id PK
    uuid userId FK
    string tokenHash UK "SHA-256 of the cookie token"
    datetime expiresAt "30 days"
    datetime revokedAt "password change/reset or 2FA off"
  }
  security_events {
    uuid id PK
    uuid userId FK
    enum type "LOGIN_OK | LOGIN_FAILED | LOCKED | PASSWORD_CHANGED | TWO_FA_ON | …"
    string ipAddress
    string userAgent
  }
  addresses {
    uuid id PK
    uuid userId FK
    string label "Home / Office"
    string fullName
    string phone
    string region "Metro Manila (NCR)"
    string province "null for NCR"
    string city
    string barangay
    string street
    string postalCode
    bool isDefault
  }
```

- **Signed-in devices** = `sessions` (one chain per device; `location` from the hosting provider's headers). "Sign out of all other devices" revokes every other session and their 2FA trust. A password change revokes all sessions and sets `passwordChangedAt`.
- **Google sign-in:** at most one Google account per Vendora account (`userId + provider` unique), and a Google account never serves two Vendora accounts (`provider + providerUserId` unique). Migration `20261119150000_google_sign_in`.
- **Two-step verification:** the authenticator secret is encrypted; backup codes are keyed hashes; "Trust this device for 30 days" = `trusted_devices` (cookie token hashed), all revoked by a password change/reset or turning 2FA off. Added in migration `20261119090000_two_factor_trusted_devices`.
- **Lockout counters, rate limits and revoked access tokens** are in Redis with automatic expiry. `security_events` keeps the history shown on the "Recent security activity" screen.

## 2 · Stores (sellers)

```mermaid
erDiagram
  users ||--o| stores : "owns (one store)"
  stores ||--o{ store_documents : "verification"
  stores ||--o| payout_accounts : "gets paid to"
  users ||--o{ store_follows : "follows"
  stores ||--o{ store_follows : "followed by"
  stores {
    uuid id PK
    uuid ownerId FK,UK
    string name
    string slug UK "soundcraft-audio"
    string description
    string logoUrl
    string logoPublicId "to delete a replaced logo (6b)"
    string bannerUrl
    enum status "DRAFT | PENDING | CHANGES_REQUESTED | APPROVED | REJECTED | SUSPENDED"
    enum suspendedCause "ACCOUNT | ADMIN | WARNINGS (7c)"
    string reviewNote "the admin's note to the seller (7a)"
    datetime reviewedAt
    uuid reviewedById FK "the admin who decided"
    enum businessType "INDIVIDUAL | REGISTERED_BUSINESS"
    string legalName
    string registrationNo "DTI / SEC"
    string tinEncrypted
    string shipsFrom
    decimal ratingAvg
    int ratingCount
    int followerCount
    int warningCount "2nd warning = 7-day suspension"
    datetime approvedAt
  }
  store_documents {
    uuid id PK
    uuid storeId FK
    enum type "GOV_ID | DTI_CERT | SEC_CERT | BIR_2303 | SELFIE"
    string fileKey "private storage, never public"
    enum status "PENDING | VERIFIED | REJECTED"
    uuid reviewedById FK
    string note
  }
  payout_accounts {
    uuid id PK
    uuid storeId FK,UK
    enum method "BANK | GCASH"
    string accountName
    string accountNumberEncrypted
    string last4 "shown as •••• 0142"
    datetime verifiedAt
  }
  store_follows {
    uuid userId FK
    uuid storeId FK
  }
```

## 3 · Catalog

```mermaid
erDiagram
  categories ||--o{ categories : "parent of"
  categories ||--o{ products : "contains"
  stores ||--o{ products : "sells"
  products ||--|{ product_variants : "comes in"
  products ||--o{ product_images : "photos"
  products ||--o{ reviews : "reviewed in"
  users ||--o{ reviews : "writes"
  users ||--o{ wishlist_items : "saves"
  products ||--o{ wishlist_items : "saved in"
  categories {
    uuid id PK
    uuid parentId FK "Electronics → Headphones"
    string name
    string slug UK
    int sortOrder
  }
  products {
    uuid id PK
    uuid storeId FK
    uuid categoryId FK
    string title
    string slug "unique per store"
    text description
    enum status "DRAFT | ACTIVE | ARCHIVED | REMOVED"
    string removedReason "why Moderation removed it (7d)"
    decimal ratingAvg
    int ratingCount
    int soldCount
    jsonb specs "Specifications tab"
    tsvector searchVector "generated, for search"
    string variantLabel "Color, Size, Model (6b)"
    bool expressAvailable "6b"
    bool lowStockAlert "6b"
    int version "raised by seller edits (6b)"
  }
  product_variants {
    uuid id PK
    uuid productId FK
    string sku "unique per store"
    string name "Midnight Black"
    int priceCentavos
    int compareAtCentavos "crossed-out price"
    timestamptz saleEndsAt "deal countdown"
    int stock "never below 0"
    int weightGrams
    bool isActive
    timestamptz lowStockAlertedAt "low-stock email sent (6c)"
  }
  product_images {
    uuid id PK
    uuid productId FK
    string url "Cloudinary"
    string publicId UK "null for demo photos"
    string alt
    int sortOrder "0 = cover, up to 7"
  }
  reviews {
    uuid id PK
    uuid productId FK
    uuid userId FK
    uuid orderItemId FK,UK "verified purchase, one review per item bought"
    int rating "1-5"
    string title
    text body
    int helpfulCount
    enum status "PUBLISHED | HIDDEN"
  }
  wishlist_items {
    uuid userId FK
    uuid productId FK
    int priceAtSaveCentavos "for price-drop alerts"
    int notifiedPriceCentavos "last emailed price (6b)"
  }
```

- **Search** (milestone 4a, migration `20261120090000_catalog_search`) runs inside PostgreSQL, with no extra search service:
  - `searchVector` is a **generated** `tsvector` column (title weight A, description weight B, `english` stemming), so PostgreSQL keeps it in step with every insert and edit. A GIN index makes `@@ websearch_to_tsquery(...)` fast.
  - Typos fall back to `pg_trgm` `word_similarity` on the title (GIN trigram index), only when the words match nothing. The extension is created by the migration.
  - Prisma can't describe generated columns, so the schema marks `searchVector` as `Unsupported("tsvector")` and the SQL is hand-written in the migration.
- **Specifications** (`specs`, JSONB): `[{ "label": "Battery life", "value": "30 hours" }]`. They're only shown, never filtered on, so a JSON list beats a separate table. CHECK: it's a list of at most 30.
- **Deal countdown** (`saleEndsAt`): after it, the variant sells at `compareAtCentavos` again, worked out when the price is read (TypeScript and SQL share one rule), so no job has to end deals. CHECK: a countdown needs a regular price to go back to.
- **Ratings** (milestone 4b): `ratingAvg`/`ratingCount` on products and stores are stored, because search filters and sorts by them, but never typed in. `recomputeRatings()` (`src/modules/reviews/ratings.ts`) rebuilds them from the PUBLISHED reviews whenever reviews change: the seed, writing, editing or deleting a review (milestone 5c, in the same transaction, with the store row locked so simultaneous reviews can't recompute from a stale count), hiding one or removing a product in milestone 7. A store counts all its products' reviews except products removed by moderation. "98% positive" (4–5★ in the last 12 months) is computed when read.
- **Follows**: `store_follows` has one row per shopper and store (primary key), and `stores.followerCount` is a counter kept in step in the same transaction. The counter moves only when a row was really inserted or deleted, so double clicks can't inflate it. The demo stores start from a demo number.
- **Becoming a seller** (milestone 6a, migrations `20261123090000_store_draft_status` and `20261123090100_seller_onboarding`): stores start as `DRAFT` (new enum values get a migration of their own, because PostgreSQL can't use a value in the transaction that adds it). `submittedAt` is required for every store past DRAFT (CHECK; existing stores were back-filled). `categoryId` is a top-level category chosen in onboarding. `payout_accounts.bankName` is required for BANK and absent for GCASH (CHECK). `store_documents.format`/`bytes` are read from Cloudinary, never from the browser; `fileKey` is the private file's storage id. `tinEncrypted` and `accountNumberEncrypted` are AES-256-GCM, bound to the store.
- **Tracking** (milestone 5c): a package's milestones are columns on `seller_orders` (`shippedAt` with `courier` and `trackingNumber`, `deliveredAt`, `cancelledAt`), set by the seller in milestone 6. `shipment_events` holds only the extra updates in between ("Arrived at Manila sorting hub · Pasay City"), so the timeline never lists a milestone twice.
- **Demo reviews** are real rows: 40 demo shoppers with delivered orders (`orders` → `seller_orders` → `order_items`), each review linked to its order item. The seed replaces only those shoppers' orders and reviews.
- **Wishlist** (milestone 4c): one row per shopper and product (primary key), with `priceAtSaveCentavos` = the price when saved, kept on re-save. A price drop is today's effective price below it, worked out when read. Rows stay when a product stops being sold (shown as unavailable); they go when the shopper removes them or the account is deleted (cascade).
- **Seller products** (milestone 6b, migration `20261124090000_seller_products`):
  - `variantLabel` names a product's one variant option (CHECK: 1–30 characters, not blank).
  - `expressAvailable` decides whether a package with this product can go Express. `lowStockAlert` is the seller's "alert me under 10" (the email comes in 6c).
  - `version` is raised by every seller edit, so an edit from an out-of-date form is refused (CHECK ≥ 1). Orders (sold count) and reviews (rating) change the row but not the version, so they never block an edit.
  - Photos: up to 8 per product (CHECK `sortOrder` 0–7), and one stored file is one photo (unique `publicId`; the demo photos have none).
  - A variant that sold is hidden (`isActive = false`), not deleted, because `order_items` points at it (Restrict); a product that sold can't be deleted.
- **Price-drop emails** (6b): `wishlist_items.notifiedPriceCentavos` is the price we last emailed about (another email needs a lower one; reset when the drop is over; CHECK ≥ 0). `users.priceDropEmails` is the one-click unsubscribe switch, and `users.priceDropEmailedAt` keeps it to one email a day. `stores.logoPublicId` lets a replaced logo be deleted from Cloudinary.

## 4 · Cart, orders & payments

```mermaid
erDiagram
  users ||--o| carts : "has"
  carts ||--o{ cart_items : "holds"
  product_variants ||--o{ cart_items : "in"
  users ||--o{ orders : "places"
  orders ||--|{ seller_orders : "split per seller"
  stores ||--o{ seller_orders : "fulfils"
  seller_orders ||--|{ order_items : "contains"
  product_variants ||--o{ order_items : "bought as"
  seller_orders ||--o{ shipment_events : "tracking timeline"
  orders ||--o{ payments : "paid by"
  seller_orders ||--o{ return_requests : "returns"
  payments ||--o{ refunds : "refunded by"
  seller_orders ||--o| refunds : "cancelled package"
  carts {
    uuid id PK
    uuid userId FK,UK
  }
  cart_items {
    uuid cartId FK
    uuid variantId FK
    int quantity
  }
  orders {
    uuid id PK
    string orderNumber UK "VD-21458"
    uuid userId FK
    enum status "PENDING_PAYMENT | PLACED | COMPLETED | CANCELLED"
    enum paymentMethod "GCASH | MAYA | CARD | COD"
    int subtotalCentavos
    int deliveryCentavos
    int totalCentavos
    json shippingAddress "snapshot"
    datetime placedAt
  }
  seller_orders {
    uuid id PK
    uuid orderId FK
    uuid storeId FK
    enum status "PREPARING | SHIPPED | DELIVERED | CANCELLED | RETURN_REQUESTED | RETURNED"
    enum deliveryOption "STANDARD | EXPRESS"
    int subtotalCentavos
    int deliveryCentavos
    int platformFeeCentavos "5%, 0% in first 30 days"
    string courier "UK with trackingNumber (6c)"
    string trackingNumber "letters and digits only"
    int packageWeightGrams "6c, optional"
    datetime shipBy "6:00 PM Manila, 2 days after payment"
    datetime shippedAt
    datetime deliveredAt
    enum deliveryConfirmedBy "BUYER | AUTO (6c)"
    enum cancelledBy "SELLER | BUYER | SYSTEM (6c-2)"
    enum cancelReason "OUT_OF_STOCK | … | NOT_SHIPPED_IN_TIME"
    datetime lateNotifiedAt "seller warned"
    datetime cancelWarnedAt "seller warned"
  }
  order_items {
    uuid id PK
    uuid sellerOrderId FK
    uuid variantId FK
    string productTitle "snapshot"
    string variantName "snapshot"
    string imageUrl "snapshot"
    int unitPriceCentavos
    int quantity
  }
  shipment_events {
    uuid id PK
    uuid sellerOrderId FK
    string status
    string message "Arrived at Manila sorting hub"
    string location
    datetime occurredAt
  }
  payments {
    uuid id PK
    uuid orderId FK
    enum provider "PAYMONGO | COD"
    string providerRef UK "PayMongo payment intent id"
    int amountCentavos
    enum status "PENDING | AWAITING_ACTION | PAID | FAILED | EXPIRED | REFUNDED"
    string failureReason
    datetime paidAt
  }
  refunds {
    uuid id PK
    uuid paymentId FK
    uuid sellerOrderId FK "UK: one per cancelled package"
    int amountCentavos "> 0"
    enum reason "PACKAGE_CANCELLED | DUPLICATE_PAYMENT | LATE_PAYMENT_SOLD_OUT"
    enum status "PENDING | SENT | FAILED"
    string providerRefundId UK "PayMongo ref_…"
    int attempts
    datetime nextAttemptAt "hourly retries, 3 days"
    enum sentVia "PAYMONGO_API | PAYMONGO_DASHBOARD | OTHER_TRANSFER (7b)"
    string manualReference "another transfer's reference"
    uuid handledById FK "the Finance admin who closed it"
  }
  return_requests {
    uuid id PK
    uuid sellerOrderId FK
    uuid userId FK
    string reason
    enum status "REQUESTED | APPROVED | REJECTED | REFUNDED"
    int refundCentavos
  }
```

- **One checkout = one `order`, split into one `seller_order` per store.** Each seller ships, tracks and gets paid separately, which is the "3 packages" on the confirmation screen.
- **Cart and addresses** (milestone 5a, migration `20261121090000_cart_addresses`): `cart_items.priceAtAddCentavos` remembers the price the shopper last saw ("Price changed since you added it"). Addresses are stored in Philippine formats (CHECK: mobile `+639XXXXXXXXX`, 4-digit postal code) with one default per shopper (a partial unique index, `WHERE "isDefault"`).
- **Stock can't oversell.** Placing an order takes stock with one atomic update (`stock = stock − qty` only if enough is left), all inside one transaction with the order. A failed or expired payment (15 min) puts the stock back.
- **Checkout** (milestone 5b, migration `20261122090000_checkout_payments`): `orders.idempotencyKey` is unique per shopper, so "Place order" sent twice can only create one order. Each PayMongo attempt is a `payments` row: `providerRef` = the checkout session (`cs_…`), `providerPaymentId` = the payment that settled it (`pay_…`, used for refunds), `checkoutUrl` = PayMongo's page. An unpaid online order holds its stock until `expiresAt` (15 minutes, stretched while PayMongo is mid-payment, at most 45).
- **`webhook_events`** (below) stores every PayMongo event ID once, so a repeated webhook can't mark an order paid twice.
- **Cancellations and refunds** (milestone 6c-2, migration `20261126090000_cancellations_refunds`): a cancelled paid package records `cancelledBy` and `cancelReason` (both or neither, only on CANCELLED: CHECK). `refunds` holds every refund before it's sent: one per cancelled package (unique `sellerOrderId`), the reason, `status` PENDING / SENT / FAILED, `attempts` and `nextAttemptAt` for the hourly retries, and PayMongo's id once sent (CHECK: a SENT refund has it). The code locks the payment row and keeps a payment's refunds within what was paid.
- **Seller orders** (milestone 6c, migration `20261125090000_seller_orders`): a package that left the seller always has its courier, tracking number and `shippedAt`, and a delivered one its `deliveredAt` (CHECKs). A tracking number is unique per courier (`seller_orders_courier_trackingNumber_key`), so a seller can't reuse another package's number. Delivery is confirmed by the buyer or automatically 7 days after shipping (`deliveryConfirmedBy`), found through `(status, shippedAt)`. `product_variants.lowStockAlertedAt` remembers that the seller was told a variant is below 10 (cleared when restocked).

## 5 · Seller money & admin

```mermaid
erDiagram
  stores ||--o{ ledger_entries : "balance"
  seller_orders ||--o{ ledger_entries : "creates"
  stores ||--o{ payouts : "receives"
  payouts ||--o{ ledger_entries : "settles"
  stores ||--o{ store_daily_visits : "visits per day"
  products ||--o{ product_flags : "flagged"
  users ||--o{ audit_logs : "admin actions"
  ledger_entries {
    uuid id PK
    uuid storeId FK
    uuid sellerOrderId FK
    uuid payoutId FK
    enum type "SALE | FEE | REFUND | PAYOUT | ADJUSTMENT"
    int amountCentavos "+ or −"
    string description "Sale · VD-21458"
    datetime availableAt "delivery + 7 days"
  }
  payouts {
    uuid id PK
    uuid storeId FK
    string reference UK "PO-2026-1117"
    int amountCentavos
    enum status "PROCESSING | PAID | FAILED"
    int orderCount "history row (6d)"
    int grossCentavos
    int feesCentavos
    datetime paidAt
    string transferReference "bank or GCash reference (7b)"
    uuid handledById FK "the Finance admin who marked it"
  }
  store_daily_visits {
    uuid storeId PK
    date day PK "Philippine day"
    int visits "unique visitors (6d)"
  }
  webhook_events {
    uuid id PK
    string providerEventId UK
    string type "payment.paid"
    json payload
    datetime processedAt
  }
  product_flags {
    uuid id PK
    uuid productId FK
    enum source "BUYER_REPORT | AI"
    string reason
    int riskScore "0-100 (AI)"
    enum status "OPEN | KEPT | REMOVED"
    uuid resolvedById FK
    uuid orderId FK "the reporter's own order (7d)"
  }
  store_warnings {
    uuid id PK
    uuid storeId FK
    uuid productId FK
    string reason
    uuid issuedById FK
    datetime withdrawnAt "a restore can withdraw it (7d)"
  }
  audit_logs {
    uuid id PK
    uuid actorId FK
    string action "store.approve, store.view_tin, payout_account.verify…"
    string targetType
    uuid targetId
    json metadata
    string ipAddress
  }
```

- **Payouts** (milestone 6d, migration `20261127090000_dashboard_payouts`): a payout links the store's available lines and adds a PAYOUT line (CHECK: it belongs to a payout and is negative); one PROCESSING payout per store (partial unique index); PAID has `paidAt`, FAILED a reason (CHECK); `orderCount`, `grossCentavos` and `feesCentavos` are the history row, written when it's made. A failed payout unlinks its lines and adds a balancing ADJUSTMENT line. `store_daily_visits` keeps unique visitors per store per Philippine day (copied from Redis).
- **A seller's balance is the sum of their ledger entries,** not a number that gets overwritten. Every peso can be traced to an order, fee, refund or payout, the way accounting systems do it.
  - Example: a ₱9,998 sale (+999800), the fee (−50000), and later a payout (−949800).
  - **Written at delivery** (milestone 6c), in the same transaction that marks the package delivered: a `SALE` line and a `FEE` line (none in a store's first 30 days), both available 7 days after delivery. A partial unique index, `(sellerOrderId, type) WHERE type IN ('SALE', 'FEE')`, allows one of each per package, so a package can never be credited twice. The migration wrote these lines for packages delivered before 6c.
- **Admin actions always write an `audit_logs` row,** in the same transaction as the change; so does every look at a full TIN, a private document or a payout account number. Admin questions to Vendora AI (8b-2) are rows too (`ai.ask`, target `ai_conversation`, metadata: the question, the lookups that ran, the outcome), written when the answer ends, since they change nothing. So are AI flags (8c: `product.ai_flag` with `actorId` null, the score, the reason and the model). `actorId` is null when a command on the server did it (`npm run store:approve`, `admin:create`). Newest first through `audit_logs_createdAt_idx`.
- **Moderation** (milestone 7d, migration `20261203090000_moderation`): a shopper's report is a `product_flags` row (source BUYER_REPORT; CHECK: one of the form's reasons; `orderId` = their own order, if attached). A partial unique index allows one OPEN report per listing per shopper; a decided flag has `resolvedAt` (CHECK). A removed product keeps `removedAt`, `removedReason` (CHECK: required while REMOVED; the seller sees it) and `removedById`; Restore makes it ARCHIVED (inactive). `store_warnings` holds every warning (reason, listing, who, when, and `withdrawnAt` when a restore withdrew it); `stores.warningCount` counts the ones not withdrawn. Two warnings within 90 days suspend the store for 7 days: `suspendedCause` WARNINGS with `suspendedUntil`, which a job clears.
- **Stores by Support** (milestone 7c-2, migration `20261201090000_stores_admin`): `stores.suspendedReason` is Support's reason, shown to the seller (CHECK `stores_suspended_reason_chk`: a store suspended by Support always has one). `store_slug_redirects` keeps a renamed store's old addresses: each redirects to the store forever and is reserved (the name checks look here too), so no other store can take a renamed store's old name. Renaming back to an old name deletes that row.
- **Users by Support** (milestone 7c-1, migration `20261130090000_users_admin`): a suspended account has `suspendedAt`, `suspendedReason` (the person is told) and `suspendedById` (CHECK `users_suspended_chk`); a suspended store has `suspendedAt` and `suspendedCause` (ACCOUNT: its owner's account was suspended, and reactivating the account brings it back; ADMIN: Support, 7c-2; WARNINGS: 7d) (CHECK `stores_suspended_chk`). `two_factor_resets` holds Support's reset requests: the written identity check, who asked, a keyed hash of the owner's link, 24 hours; confirmed or cancelled, never both (CHECK). The rules only demand the facts while suspended (reactivating clears them; history lives in the audit log).
- **Payouts and refunds by Finance** (milestone 7b, migration `20261129090000_money`): `payouts.transferReference` is the bank or GCash transfer's reference (CHECK `payouts_paid_reference_chk`: every PAID payout has one; the demo history was back-filled with `DEMO-…`), and `payouts.handledById` the Finance admin who marked it. `refunds.sentVia` says how a SENT refund reached the shopper: `PAYMONGO_API` (our call), `PAYMONGO_DASHBOARD` (an admin refunded in PayMongo's dashboard; its `providerRefundId` was checked with PayMongo) or `OTHER_TRANSFER` (`manualReference`, e.g. a GCash reference); `handledById` is the admin who closed it by hand. `refunds_sent_chk` was rewritten: a SENT refund has `sentAt`, a `sentVia` (tested first, because in SQL a NULL would make the rest "unknown", and a CHECK lets unknown through) and the matching id or reference.
- **Seller approvals** (milestone 7a, migrations `20261128090000_admin_enums` and `20261128090100_admin`): `users.adminRoles` lists an admin's roles (CHECK `users_admin_roles_chk`: an ADMIN has at least one, nobody else has any). Stores get `CHANGES_REQUESTED` (the seller can edit and submit again; REJECTED is final), plus `reviewNote`, `reviewedAt` and `reviewedById` (CHECK `stores_review_note_chk`: CHANGES_REQUESTED and REJECTED always carry a note). The new enum value has its own migration, as in 6a.

## 6 · AI assistant (milestone 8)

Built in milestone 8a (migration `20261205090000_ai_assistant`).

```mermaid
erDiagram
  users ||--o{ ai_conversations : "owns (signed in)"
  products ||--o{ ai_conversations : "Ask about this product"
  products ||--o| listing_checks : "Vendora AI's check (8c)"
  ai_conversations ||--o{ ai_messages : "transcript, in order"
  ai_conversations {
    uuid id PK
    enum scope "SHOPPER, SELLER, ADMIN"
    uuid userId FK "or visitorHash (CHECK: exactly one)"
    char64 visitorHash "SHA-256 of the signed-out browser's cookie"
    uuid productId FK
    varchar title "the first question"
    int questionCount "0-20 (CHECK)"
    timestamptz busyUntil "one answer at a time"
    timestamptz lastMessageAt "deleted after 30 days"
  }
  ai_messages {
    uuid id PK
    uuid conversationId FK
    int seq "unique per chat"
    enum role "USER, ASSISTANT"
    json content "exact API blocks (CHECK: non-empty array)"
    text text "what the chat shows"
    jsonb cards "linked product ids and order numbers"
    int inputTokens "plus output, cache read, cache write"
  }
  listing_checks {
    uuid productId PK "one row per listing"
    enum status "QUEUED, CHECKING, IDLE"
    char64 fingerprint "what shoppers read now"
    timestamptz dueAt "2 min after the last save; later after a failure"
    char64 checkedFingerprint "what the last result is about"
    int riskScore "0-100 (CHECK); null if declined"
    varchar reason "a report reason or NONE (CHECK)"
    text_array quotes "the listing's own words, at most 3"
  }
```

- A chat has **exactly one owner** (CHECK `ai_conversations_owner_chk`): an account, or, signed out, one browser (`visitorHash` is the SHA-256 of a random httpOnly cookie; the cookie itself is never stored). Signed-out chats are shopper chats only (CHECK `ai_conversations_visitor_chk`). At most 20 questions per chat (CHECK `ai_conversations_questions_chk`, also when two arrive at once).
- `ai_messages` is the **transcript sent to Claude**, one row per API message in `seq` order (unique per chat), replayed byte for byte on every later question: append-only, because Claude's thinking blocks are only valid in the exact conversation that produced them. `content` is `json`, not `jsonb`: `jsonb` would reorder keys, changing what's replayed (and missing the prompt cache). CHECK `ai_messages_content_chk`: always a non-empty array, so a stored message can always be sent back. `text` is what the chat shows (the question, or the whole answer); lookup steps have none. `cards` keeps only ids and order numbers: the cards are read live.
- Tokens per answer step are kept for cost reporting; the daily spending total itself lives in Redis (below).
- Chats are deleted 30 days after `lastMessageAt` (messages cascade). Seller and admin scopes came in 8b (no new tables).
- **AI listing checks** (8c, migration `20261206090000_listing_checks`): `listing_checks` keeps one row per listing, the latest result and whether new content waits. `fingerprint` is a SHA-256 of what shoppers read; a save queues a check only when it differs from `checkedFingerprint`. A job claims a row with a conditional update (QUEUED → CHECKING with `lockedUntil`, CHECK `listing_checks_checking_chk`), so two servers can't check one listing at once, and a crashed check is taken again after it. The result is written only if the fingerprint is still the one checked (a listing changed mid-check gets checked again instead). CHECK `listing_checks_result_chk`: a finished check says when and of what, and has a score unless Claude declined (then none).
- A risky result is a `product_flags` row with source AI: no reporter or order, one of the report reasons or AI_DECLINED, and a score unless declined (CHECK `product_flags_ai_chk`); buyer reports never have a score (`product_flags_score_source_chk`). A partial unique index (`product_flags_one_open_ai`) allows one OPEN AI flag per listing: a new check updates it. Moderation's Keep / Remove close it with any reports.

## What lives in Redis instead

| Key | Expires |
|---|---|
| Rate-limit counters | 15 min window |
| Failed sign-ins per account + per IP → lockout | 15 min |
| Revoked access-token IDs (after sign-out / password change) | when the token would expire (15 min) |
| Half-finished sign-ins ("enter your 2FA code" / "set up 2FA") | 5 min / 15 min |
| Authenticator codes already used (replay protection) | 2 min |
| "Confirm it's you" done on a sign-in chain (device) | 10 min |
| Product/category cache (milestone 4) | minutes |
| Vendora AI: questions asked today (per account, or per network address signed out) and today's spending in millionths of a dollar (milestone 8a) | 2 days (the key names the Philippine day) |
