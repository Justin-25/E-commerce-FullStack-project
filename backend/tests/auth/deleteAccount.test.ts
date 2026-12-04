/** "Delete account" (F2b-3): the person is erased everywhere, the business records stay, and it's refused when it shouldn't happen. */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BackgroundMailer } from "../../src/lib/backgroundMailer.js";
import { deletedEmail } from "../../src/lib/deletedAccount.js";
import { DevOutbox } from "../../src/lib/email.js";
import { PayMongoError, withoutPersonalDetails } from "../../src/lib/paymongo.js";
import { approveStore } from "../../src/modules/seller/approval.js";
import { admins } from "../support/admins.js";
import { AUTH, GOOD_PASSWORD } from "../support/authHarness.js";
import { setCookie, type Browser } from "../support/browser.js";
import { createCatalogHarness, type CatalogHarness } from "../support/catalogHarness.js";
import { googleProfile } from "../support/fakeGoogle.js";
import { sellers } from "../support/sellers.js";
import { HOME_ADDRESS, shopping } from "../support/shopping.js";

let h: CatalogHarness;
let shop: ReturnType<typeof shopping>;
beforeAll(async () => {
  h = await createCatalogHarness();
  shop = shopping(h);
}, 120_000);
afterAll(() => h?.close());

const confirm = async (b: Browser) => expect((await b.post(AUTH.confirm, { password: GOOD_PASSWORD })).status).toBe(200);
const remove = async (b: Browser) => {
  await confirm(b);
  return b.delete(AUTH.account);
};
const row = (id: string) => h.db.prisma.user.findUniqueOrThrow({ where: { id } });

/** Every table, every column, as text: the places this text still appears ("addresses: 1 row"). */
async function whereStillFound(...needles: string[]): Promise<string[]> {
  const tables = await h.db.prisma.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`;
  expect(tables.length).toBeGreaterThan(35);
  const found: string[] = [];
  for (const { t } of tables) {
    for (const needle of needles) {
      const [{ n } = { n: 0 }] = await h.db.prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${t}" AS x WHERE x::text ILIKE '%' || $1 || '%'`, needle);
      if (n > 0) found.push(`${t}: ${n} row(s) with "${needle}"`);
    }
  }
  return found;
}

describe("What deleting erases and what stays", () => {
  it("erases the person from every table, keeps the order and the review, and signs out every device", async () => {
    // A shopper with something everywhere: an online order, a review, follow, wishlist, cart, address, AI chat, Google, two devices.
    const email = "quirina.zaldarriaga@example.com";
    const { browser: b, user } = await h.signUp({ email, name: "Quirina Zaldarriaga" });
    const address = { ...HOME_ADDRESS, fullName: "Quirina Zaldarriaga", phone: "0917 765 4321", street: "77 Mabolo Lane" };
    const addressId = (await b.post("/api/v1/addresses", address)).body.address.id as string;
    const order = await shop.order({ browser: b, addressId }, [["GL-SPF50-50", 1]], { method: "GCASH" });
    const session = h.paymongo.latest(order.id);
    h.paymongo.pay(session.id);
    const hook = h.paymongo.webhook(session.id);
    expect(hook.body).toContain(email); // PayMongo's message does name the payer
    expect((await request(h.app).post("/api/v1/webhooks/paymongo").set("content-type", "application/json").set("paymongo-signature", hook.signature).send(hook.body)).body.result).toBe("processed");
    await shop.deliver(order.id);

    const item = await h.db.prisma.orderItem.findFirstOrThrow({ where: { sellerOrder: { orderId: order.id } } });
    expect((await b.post("/api/v1/reviews", { orderItemId: item.id, rating: 5, title: "Light and not sticky", body: "No white cast at all." })).status).toBe(201);
    const follow = `/api/v1/stores/glow-lab/follow`;
    const followers = (await b.put(follow)).body.followerCount as number;
    expect((await b.put(`/api/v1/wishlist/${item.productId}`)).status).toBeLessThan(300);
    await shop.addToCart(b, [["GL-CALAMANSI-20", 1]]);
    await h.db.prisma.aiConversation.create({
      data: { scope: "SHOPPER", userId: user.id, title: "A gift for Zaldarriaga", messages: { create: { seq: 0, role: "USER", content: [{ type: "text", text: "For Quirina" }], text: "For Quirina" } } }
    });
    await h.db.prisma.oAuthAccount.create({ data: { userId: user.id, provider: "GOOGLE", providerUserId: "google-quirina", email } });
    await h.db.prisma.user.update({ where: { id: user.id }, data: { phone: "0917 765 4321" } });
    const phone = await h.browser();
    expect((await phone.post(AUTH.login, { email, password: GOOD_PASSWORD })).body.status).toBe("signed_in");

    // Another shopper, to see that nothing of theirs changes.
    const other = await shop.shopper("Benigno Katigbak");
    await other.browser.put(follow);
    const before = await whereStillFound("Zaldarriaga", email);
    expect(before.length, "the search finds the person before deleting").toBeGreaterThan(4);

    const preview = await b.get(AUTH.deletion);
    expect(preview.status).toBe(200);
    expect(preview.body).toEqual({ canDelete: true, blocks: [], reviews: 1, draftStore: null });

    const res = await remove(b);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: true, csrfToken: expect.any(String) });
    for (const name of ["vd_at", "vd_rt"]) expect(setCookie(res, name), `${name} is cleared`).toMatch(/Expires=Thu, 01 Jan 1970/);

    // Nothing personal is left in any table (the address and phone as typed, and as saved).
    expect(await whereStillFound("Zaldarriaga", "quirina", "77 Mabolo", "765 4321", "7654321", email, "google-quirina")).toEqual([]);
    expect(await row(user.id)).toMatchObject({ name: "Deleted user", email: deletedEmail(user.id), passwordHash: null, phone: null, emailVerifiedAt: null, priceDropEmails: false });
    const mine = { where: { userId: user.id } };
    const p = h.db.prisma;
    const left = await Promise.all([p.address.count(mine), p.cart.count(mine), p.wishlistItem.count(mine), p.storeFollow.count(mine), p.aiConversation.count(mine), p.session.count(mine), p.securityEvent.count(mine), p.oAuthAccount.count(mine), p.authToken.count(mine)]);
    expect(left).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);

    // The business records stay: the order with its amounts and region, the payment, the review and its stars.
    const kept = await p.order.findUniqueOrThrow({ where: { id: order.id }, include: { payments: true } });
    expect(kept).toMatchObject({ userId: user.id, status: "COMPLETED", shippingAddress: { fullName: "Deleted user", city: "Manila", region: "NCR", province: null } });
    expect(Object.keys(kept.shippingAddress as object).sort()).toEqual(["city", "fullName", "province", "region"]);
    expect(kept.payments[0]).toMatchObject({ status: "PAID", amountCentavos: kept.totalCentavos, checkoutUrl: null });
    const reviews = (await request(h.app).get(`/api/v1/products/${item.productId}/reviews`)).body.items as { author: string; body: string; rating: number }[];
    expect(reviews.find((r) => r.body === "No white cast at all.")).toMatchObject({ author: "Deleted user", rating: 5 });

    // Both devices are out at once, refreshing doesn't help, and the old password is gone.
    for (const device of [b, phone]) {
      await device.loadCsrfToken(); // so a 401 below is about the sign-in, not the token
      expect((await device.get(AUTH.me)).status).toBe(401);
      expect((await device.get("/api/v1/addresses")).status).toBe(401);
      expect((await device.post(AUTH.refresh)).status).toBe(401);
    }
    expect((await (await h.browser()).post(AUTH.login, { email, password: GOOD_PASSWORD })).status).toBe(401);

    // The receipt went to the old address.
    expect(h.outbox.lastTo(email)).toMatchObject({ kind: "account-deleted", subject: "Your Vendora account was deleted" });
    // The follower count went down by this one shopper only; the other shopper still follows and keeps their address.
    expect((await other.browser.get(follow)).body).toEqual({ following: true, followerCount: followers });
    expect((await other.browser.get("/api/v1/addresses")).body.addresses).toHaveLength(1);
  });

  it("the same email can sign up again, and gets a new, empty account", async () => {
    const email = "comes-back@example.com";
    const first = await h.signUp({ email });
    expect((await remove(first.browser)).status).toBe(200);
    h.advance(61);
    const second = await h.signUp({ email });
    expect(second.user.id).not.toBe(first.user.id);
    expect((await second.browser.get("/api/v1/orders")).body.items ?? []).toEqual([]);
  });

  it("a Google account is disconnected: signing in with it again makes a new account", async () => {
    const profile = googleProfile("returning@gmail.com");
    const b = await h.browser();
    await h.googleSignIn(b, profile);
    await b.loadCsrfToken();
    const id = (await b.get(AUTH.me)).body.user.id as string;
    // No password: the proof is a code by email.
    expect((await b.post(AUTH.confirmSendCode)).status).toBe(202);
    expect((await b.post(AUTH.confirm, { code: h.codeFor("returning@gmail.com") })).status).toBe(200);
    expect((await b.delete(AUTH.account)).status).toBe(200);

    const again = await h.browser();
    await h.googleSignIn(again, profile);
    const me = (await again.get(AUTH.me)).body.user as { id: string; email: string };
    expect(me.email).toBe("returning@gmail.com");
    expect(me.id).not.toBe(id);
  });

  it("admins see that it happened (not who it was), and the account leaves the Users list", async () => {
    const { browser, user } = await h.signUp({ email: "gone-for-admins@example.com", name: "Gina Gone" });
    expect((await remove(browser)).status).toBe(200);
    const support = await admins(h).admin(["SUPPORT"]);
    const entry = ((await support.browser.get("/api/v1/admin/audit?area=users")).body.items as { action: string; summary: string; target: { id: string; label: string }; ip: string | null }[]).find((i) => i.target.id === user.id);
    expect(entry).toMatchObject({ action: "user.delete", summary: "An account was deleted by its owner", target: { label: "Deleted user" }, ip: null });
    expect((await support.browser.get(`/api/v1/admin/users/${user.id}`)).status).toBe(404);
    expect((await support.browser.get("/api/v1/admin/users?q=deleted.invalid")).body.items).toEqual([]);
  });

  it("the seller of a finished order sees Deleted user, without contact details", async () => {
    const s = await sellers(h).seller({ approve: true });
    const product = await sellers(h).publish(s.browser, { variants: [{ name: "Midnight Black", sku: `SKU-${randomUUID().slice(0, 8)}`, priceCentavos: 99_900, stock: 5 }] });
    const buyer = await shop.shopper("Teresita Magbanua");
    const order = await shop.order(buyer, [[product.variants[0]!.sku, 1]]);
    await shop.deliver(order.id);
    expect((await remove(buyer.browser)).status).toBe(200);
    const view = (await s.browser.get(`/api/v1/seller/orders/${order.packages[0]!.id}`)).body;
    expect(JSON.stringify(view)).not.toMatch(/Teresita|Magbanua|0917 123 4567|Taft/);
    expect(JSON.stringify(view)).toContain("Deleted user");
  });
});

describe("When it's refused", () => {
  it("signed out, without the CSRF token, and without 'Confirm it's you' (a stolen session can't delete the account)", async () => {
    expect((await (await h.browser()).delete(AUTH.account)).status).toBe(401);
    expect((await (await h.browser()).get(AUTH.deletion)).status).toBe(401);
    const { browser, user } = await h.signUp({ email: "not-confirmed@example.com" });
    const asked = await browser.delete(AUTH.account);
    expect(asked.status).toBe(403);
    expect(asked.body.error.code).toBe("REAUTH_REQUIRED");
    await confirm(browser);
    const noToken = await browser.agent.delete(AUTH.account);
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe("CSRF_INVALID");
    // A confirmation on this device doesn't count on another one, and runs out after 10 minutes.
    const elsewhere = await h.browser();
    await elsewhere.post(AUTH.login, { email: "not-confirmed@example.com", password: GOOD_PASSWORD });
    expect((await elsewhere.delete(AUTH.account)).body.error.code).toBe("REAUTH_REQUIRED");
    h.advance(601);
    expect((await browser.delete(AUTH.account)).body.error.code).toBe("REAUTH_REQUIRED");
    expect(await row(user.id)).toMatchObject({ email: "not-confirmed@example.com", deletedAt: null });
  });

  it("while an order is unpaid, being prepared or on its way; allowed once it has arrived", async () => {
    const s = await shop.shopper();
    const refused = async (number: string) => {
      const res = await remove(s.browser);
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: "CONFLICT", details: { reason: "open_orders" } });
      const preview = (await s.browser.get(AUTH.deletion)).body;
      expect(preview).toMatchObject({ canDelete: false, blocks: [{ reason: "open_orders", total: 1, orders: [{ number }] }] });
      expect(await row(s.user.id)).toMatchObject({ deletedAt: null, name: "Maria Santos" });
      expect((await s.browser.get("/api/v1/addresses")).body.addresses).toHaveLength(1);
    };
    const unpaid = await shop.order(s, [["PO-HYDRA-750-NVY", 1]], { method: "GCASH" });
    await refused(unpaid.number);
    expect((await s.browser.post(`/api/v1/orders/${unpaid.id}/cancel`)).status).toBe(200);

    const order = await shop.order(s, [["PO-HYDRA-750-NVY", 1]]);
    await refused(order.number); // being prepared
    await shop.ship(order.packages[0]!.id);
    await refused(order.number); // on its way
    await shop.deliver(order.id);
    expect((await remove(s.browser)).status).toBe(200);
  });

  it("while a refund isn't finished, also one that needs a person", async () => {
    const s = await shop.shopper();
    const order = await shop.order(s, [["PO-HYDRA-750-SAGE", 1]], { method: "GCASH" });
    h.paymongo.pay(h.paymongo.latest(order.id).id);
    expect((await s.browser.get(`/api/v1/orders/${order.id}`)).body.order.status).toBe("PLACED");
    h.paymongo.refundRefusal = new PayMongoError(400, "available_balance_insufficient", "Insufficient balance");
    expect((await s.browser.post(`/api/v1/orders/${order.id}/cancel`)).status).toBe(200);
    const refund = await h.db.prisma.refund.findFirstOrThrow({ where: { payment: { orderId: order.id } } });
    for (const status of ["PENDING", "FAILED"] as const) {
      await h.db.prisma.refund.update({ where: { id: refund.id }, data: { status } });
      const res = await remove(s.browser);
      expect(res.body.error, status).toMatchObject({ code: "CONFLICT", details: { reason: "unfinished_refunds" } });
    }
    expect((await s.browser.get(AUTH.deletion)).body.blocks).toEqual([{ reason: "unfinished_refunds", total: 1, orders: [{ id: order.id, number: order.number }] }]);
    h.paymongo.refundRefusal = null;
    await h.db.prisma.refund.update({ where: { id: refund.id }, data: { status: "PENDING", nextAttemptAt: new Date(Date.now() - 1000) } });
    expect(await h.refunds().send(refund.id)).toBe("sent");
    expect((await remove(s.browser)).status).toBe(200);
  });

  it("for every store that was ever submitted, and for admins", async () => {
    const s = await sellers(h).seller();
    const tryIt = async () => {
      await h.kv.set(`auth:confirmed:${(await h.db.prisma.session.findFirstOrThrow({ where: { userId: s.user.id, revokedAt: null } })).familyId}`, "1", 600);
      return (await s.browser.delete(AUTH.account)).body.error;
    };
    expect(await tryIt()).toMatchObject({ code: "CONFLICT", details: { reason: "has_store" } }); // waiting for review
    await approveStore(h.db.prisma, s.store.slug, null);
    expect(await tryIt()).toMatchObject({ details: { reason: "has_store" } });
    await h.db.prisma.store.update({ where: { id: s.store.id }, data: { status: "REJECTED", reviewNote: "Test: rejected" } });
    expect(await tryIt()).toMatchObject({ details: { reason: "has_store" } });
    expect(await h.db.prisma.store.count({ where: { id: s.store.id } })).toBe(1);

    const admin = await admins(h).admin(["SUPPORT"]);
    const me = (await admin.browser.get(AUTH.me)).body.user.id as string;
    await h.kv.set(`auth:confirmed:${(await h.db.prisma.session.findFirstOrThrow({ where: { userId: me, revokedAt: null } })).familyId}`, "1", 600);
    expect((await admin.browser.delete(AUTH.account)).body.error).toMatchObject({ code: "CONFLICT", details: { reason: "admin_account" } });
    expect((await row(me)).deletedAt).toBeNull();
  });

  it("while Redis is down (the confirmation can't be checked): 503, and nothing is deleted", async () => {
    const { browser, user } = await h.signUp({ email: "redis-down@example.com" });
    await confirm(browser);
    h.redis.down = true;
    try {
      expect((await browser.delete(AUTH.account)).status).toBe(503);
    } finally {
      h.redis.down = false;
    }
    expect((await row(user.id)).deletedAt).toBeNull();
  });
});

describe("A store that was never submitted", () => {
  const draft = async () => {
    const s = await h.signUp({ email: `draft-${randomUUID().slice(0, 8)}@example.com`, name: "Dina Draft" });
    await h.enableTwoFactor(s.browser);
    const name = `Dina Crafts ${randomUUID().slice(0, 8)}`;
    expect((await s.browser.put("/api/v1/seller/store", { name, category: "electronics", shipsFrom: "Manila" })).status).toBe(200);
    expect((await s.browser.put("/api/v1/seller/store/verification", { businessType: "INDIVIDUAL", legalName: "Dina Draft", tin: "123-456-789-000" })).status).toBe(200);
    const upload = async (purpose: "store_logo" | "store_document") => {
      const id = (await s.browser.post("/api/v1/seller/uploads", { purpose })).body.upload.publicId as string;
      h.media.upload(id, { format: purpose === "store_logo" ? "png" : "pdf" });
      return id;
    };
    const document = await upload("store_document");
    expect((await s.browser.post("/api/v1/seller/store/documents", { type: "GOV_ID", publicId: document })).status).toBe(200);
    const logo = await upload("store_logo");
    expect((await s.browser.put("/api/v1/seller/store/logo", { publicId: logo })).status).toBe(200);
    expect((await s.browser.put("/api/v1/seller/store/payout-account", { method: "GCASH", accountName: "Dina Draft", accountNumber: "0917 123 4567" })).status).toBe(200);
    const family = (await h.db.prisma.session.findFirstOrThrow({ where: { userId: s.user.id, revokedAt: null } })).familyId;
    await h.kv.set(`auth:confirmed:${family}`, "1", 600);
    return { ...s, name, document, logo };
  };

  it("goes with the account: its details, its ID document and logo in storage; the name is free again", async () => {
    const s = await draft();
    expect((await s.browser.get(AUTH.deletion)).body).toEqual({ canDelete: true, blocks: [], reviews: 0, draftStore: s.name });
    expect((await s.browser.delete(AUTH.account)).status).toBe(200);
    expect(await h.db.prisma.store.count({ where: { name: s.name } })).toBe(0);
    expect(await whereStillFound("Dina Draft", s.name, s.document, s.logo)).toEqual([]);
    expect(h.media.removed).toEqual(expect.arrayContaining([s.document, s.logo]));
  });

  it("with the file storage down, the account is still deleted and the leftover files are logged for a person", async () => {
    const s = await draft();
    h.media.down = true;
    try {
      expect((await s.browser.delete(AUTH.account)).status).toBe(200);
    } finally {
      h.media.down = false;
    }
    expect((await row(s.user.id)).deletedAt).not.toBeNull();
    expect(h.logs.filter((l) => l.msg.includes("couldn't delete an uploaded file"))).toHaveLength(2);
  });
});

describe("Nothing slips in afterwards", () => {
  it("a request that was already past the sign-in check can't add an order or an address to a deleted account", async () => {
    // Asked as the server sees it once the sign-in check has passed: the services are called directly.
    const s = await shop.shopper("Late Larry");
    await shop.addToCart(s.browser, [["PO-HYDRA-750-NVY", 1]]);
    const summary = (await s.browser.post("/api/v1/checkout/summary", { addressId: s.addressId, delivery: {} })).body;
    // Only the mark: the cart and address are still there, as they'd be for a request running at the same moment.
    await h.db.prisma.user.update({ where: { id: s.user.id }, data: { deletedAt: new Date() } });
    const place = h.orders().place(s.user.id, randomUUID(), { addressId: s.addressId, delivery: {}, paymentMethod: "COD", expectedTotalCentavos: summary.totals.totalCentavos });
    await expect(place).rejects.toMatchObject({ status: 401 });
    expect(await h.db.prisma.order.count({ where: { userId: s.user.id } })).toBe(0);
    const { label, ...address } = HOME_ADDRESS;
    expect((await s.browser.post("/api/v1/addresses", { label, ...address })).status).toBe(401);
    expect(await h.db.prisma.address.count({ where: { userId: s.user.id } })).toBe(1);
  });

  it("ordering and deleting at the same moment: one of them wins, never both (truly parallel on CI's PostgreSQL)", async () => {
    for (let round = 0; round < 5; round++) {
      const s = await shop.shopper("Race Ramos");
      await shop.addToCart(s.browser, [["GL-CALAMANSI-20", 1]]);
      const summary = (await s.browser.post("/api/v1/checkout/summary", { addressId: s.addressId, delivery: {} })).body;
      await confirm(s.browser);
      const order = () =>
        s.browser.agent
          .post("/api/v1/orders")
          .set("X-CSRF-Token", s.browser.csrfToken)
          .set("Idempotency-Key", randomUUID())
          .send({ addressId: s.addressId, delivery: {}, paymentMethod: "COD", expectedTotalCentavos: summary.totals.totalCentavos });
      const [placed, deleted] = await Promise.all(round % 2 ? [order(), s.browser.delete(AUTH.account)] : [s.browser.delete(AUTH.account), order()].reverse());
      const outcome = `${placed!.status}/${deleted!.status}`;
      const orders = await h.db.prisma.order.count({ where: { userId: s.user.id } });
      const gone = (await row(s.user.id)).deletedAt !== null;
      expect({ orders, gone }, outcome).toEqual(deleted!.status === 200 ? { orders: 0, gone: true } : { orders: 1, gone: false });
      expect([200, 409], outcome).toContain(deleted!.status);
    }
  });

  it("no email is ever sent to a deleted account's placeholder address", async () => {
    const outbox = new DevOutbox();
    const mailer = new BackgroundMailer(outbox);
    const message = { kind: "refund-sent", subject: "x", text: "x" } as const;
    mailer.send({ ...message, to: deletedEmail(randomUUID()) });
    mailer.send({ ...message, to: "someone@example.com" });
    await mailer.drain();
    expect(outbox.sent.map((m) => m.to)).toEqual(["someone@example.com"]);
  });
});

describe("Stored PayMongo messages", () => {
  const message = {
    data: {
      id: "evt_1",
      attributes: {
        type: "checkout_session.payment.paid",
        data: {
          id: "cs_1",
          attributes: {
            billing: { name: "Old Payer", email: "old@example.com", phone: "0917", address: { line1: "1 Old St" } },
            customer_email: "old@example.com",
            line_items: [{ name: "Headphones", amount: 100, quantity: 1 }, { name: "Mug", amount: 50, quantity: 2 }],
            payments: [{ id: "pay_1", attributes: { amount: 200, billing: { name: "Old Payer" }, source: { type: "card", last4: "4242", brand: "visa" }, paid_at: 1, fee: null, livemode: false } }],
            empty: {},
            none: []
          }
        }
      }
    }
  };
  const clean = {
    data: {
      id: "evt_1",
      attributes: {
        type: "checkout_session.payment.paid",
        data: {
          id: "cs_1",
          attributes: {
            line_items: [{ name: "Headphones", amount: 100, quantity: 1 }, { name: "Mug", amount: 50, quantity: 2 }],
            payments: [{ id: "pay_1", attributes: { amount: 200, source: { type: "card", brand: "visa" }, paid_at: 1, fee: null, livemode: false } }],
            empty: {},
            none: []
          }
        }
      }
    }
  };

  it("new ones are stored without the payer's details, everything else unchanged", () => {
    expect(withoutPersonalDetails(message)).toEqual(clean);
  });

  it("the migration cleans the older ones the same way, and running it again changes nothing", async () => {
    const sql = readFileSync(join(import.meta.dirname, "..", "..", "prisma", "migrations", "20261207090000_webhook_personal_details", "migration.sql"), "utf8");
    const [fn, update] = [sql.slice(0, sql.indexOf("UPDATE ")), sql.slice(sql.indexOf("UPDATE "))];
    const { id } = await h.db.prisma.webhookEvent.create({ data: { provider: "PAYMONGO", providerEventId: `evt_old_${randomUUID()}`, type: "checkout_session.payment.paid", payload: message } });
    for (let run = 1; run <= 2; run++) {
      // One transaction, so both statements use the same connection (the function is temporary).
      await h.db.prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(fn);
        await tx.$executeRawUnsafe(update);
      });
      expect((await h.db.prisma.webhookEvent.findUniqueOrThrow({ where: { id } })).payload, `run ${run}`).toEqual(clean);
    }
  });
});
