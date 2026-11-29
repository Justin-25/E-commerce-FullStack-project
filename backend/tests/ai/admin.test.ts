import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AiUnavailableError } from "../../src/lib/ai.js";
import { formatPeso } from "../../src/lib/money.js";
import { REGIONS } from "../../src/modules/addresses/addresses.schemas.js";
import { ADMIN_SYSTEM } from "../../src/modules/ai/prompts.js";
import { admins } from "../support/admins.js";
import { ask, CHATS, newChat, resultJson, toolResults } from "../support/aiChat.js";
import { createCatalogHarness, type CatalogHarness } from "../support/catalogHarness.js";
import { answer, lookup, toolUse } from "../support/fakeClaude.js";
import { sellers } from "../support/sellers.js";
import { shopping } from "../support/shopping.js";

type Admin = Awaited<ReturnType<ReturnType<typeof admins>["admin"]>>;
let h: CatalogHarness;
let support: Admin, finance: Admin, moderator: Admin, everything: Admin;
let lateStore: { id: string; name: string };
let pendingStore: { id: string; name: string };
let refundOrder: string;
const ADMIN_TOOLS = ["marketplace_sales", "shipping_performance", "stores_overview", "applications", "users_overview", "money", "moderation_overview"];
const HOUR = 60 * 60 * 1000;

beforeAll(async () => {
  h = await createCatalogHarness();
  const adm = admins(h);
  [support, finance, moderator, everything] = [await adm.admin(["SUPPORT"]), await adm.admin(["FINANCE"]), await adm.admin(["MODERATION"]), await adm.admin(["SUPPORT", "FINANCE", "MODERATION"])];

  // A store with one package of each kind: late now, shipped late, cancelled automatically, on time, cancelled because the buyer asked.
  const sell = sellers(h);
  const shop = shopping(h);
  const seller = await sell.seller({ approve: true, name: "Lito Garcia" });
  lateStore = seller.store;
  await sell.publish(seller.browser, { title: "Rattan Basket", category: "kitchen", variants: [{ name: "Natural", sku: "AI-ADM-BASKET", priceCentavos: 20_000, stock: 50 }] });
  const pkgs: string[] = [];
  for (let i = 0; i < 5; i++) pkgs.push((await shop.order(await shop.shopper(`Buyer ${i} Santos`), [["AI-ADM-BASKET", 1]])).packages[0]!.id);
  const now = Date.now();
  await h.db.prisma.sellerOrder.update({ where: { id: pkgs[0] }, data: { shipBy: new Date(now - HOUR) } });
  await shop.ship(pkgs[1]!, { at: new Date(now - 24 * HOUR) });
  await h.db.prisma.sellerOrder.update({ where: { id: pkgs[1] }, data: { shipBy: new Date(now - 48 * HOUR) } });
  await h.db.prisma.sellerOrder.update({ where: { id: pkgs[2] }, data: { status: "CANCELLED", cancelledAt: new Date(now), cancelledBy: "SYSTEM", cancelReason: "NOT_SHIPPED_IN_TIME" } });
  await shop.ship(pkgs[3]!);
  expect((await seller.browser.post(`/api/v1/seller/orders/${pkgs[4]}/cancel`, { reason: "BUYER_ASKED" })).status).toBe(200);

  // A refund that needs a person (PayMongo gave up), on the on-time package's order.
  const pkg = await h.db.prisma.sellerOrder.findUniqueOrThrow({ where: { id: pkgs[3] }, select: { orderId: true, order: { select: { orderNumber: true } } } });
  const payment = await h.db.prisma.payment.findFirstOrThrow({ where: { orderId: pkg.orderId } });
  await h.db.prisma.refund.create({ data: { paymentId: payment.id, sellerOrderId: pkgs[3]!, amountCentavos: 20_000, reason: "PACKAGE_CANCELLED", status: "FAILED", attempts: 72 } });
  refundOrder = `VD-${pkg.order.orderNumber}`;

  pendingStore = (await sell.seller({ name: "Nina Flores" })).store; // submitted, waiting for review

  // Open reports: two on one listing, one on another.
  const [aura, quiet] = [await h.idOf("aurasound-pro"), await h.idOf("quietwave-travel")];
  for (const [productId, reason] of [[aura, "COUNTERFEIT"], [aura, "COUNTERFEIT"], [quiet, "MISLEADING"]] as const) {
    expect((await (await shop.shopper("Reporter Reyes")).browser.post(`/api/v1/products/${productId}/report`, { reason })).status).toBe(201);
  }
  // And one Moderation already decided (kept): it's no longer open.
  const lite = await h.idOf("aurasound-lite");
  expect((await (await shop.shopper("Reporter Reyes")).browser.post(`/api/v1/products/${lite}/report`, { reason: "OFFENSIVE" })).status).toBe(201);
  expect((await moderator.browser.post(`/api/v1/admin/moderation/${lite}/keep`, {})).status).toBe(200);
}, 300_000);
afterAll(() => h.close());
beforeEach(() => h.claude.reset());
afterEach(() => {
  if (h.claude.stepErrors.length) throw h.claude.stepErrors[0];
  expect(h.claude.pending, "scripted replies left unused").toBe(0);
});

const adminChat = (a: Admin) => newChat(a.browser, { scope: "admin" });
const auditRows = (conversationId: string) => h.db.prisma.auditLog.findMany({ where: { action: "ai.ask", targetId: conversationId }, orderBy: { createdAt: "asc" } });

/**
 * No person may reach Claude: every account's name and email, phones, the TIN and legal name, addresses. (The demo
 * stores' owner accounts are named after their store, a business name that is meant to show.)
 */
async function expectNoPeople(sent: string) {
  const [people, stores] = await Promise.all([h.db.prisma.user.findMany({ select: { name: true, email: true } }), h.db.prisma.store.findMany({ select: { name: true } })]);
  const storeNames = new Set(stores.map((s) => s.name));
  for (const p of people) {
    expect(sent).not.toContain(p.email);
    if (p.name.includes(" ") && !storeNames.has(p.name)) expect(sent, p.name).not.toContain(p.name);
  }
  for (const secret of ["123-456-789-000", "Ana Maria Reyes", "Taft Avenue", "0917", "+639"]) expect(sent).not.toContain(secret);
}

describe("Ask your data for admins: who can use it", () => {
  it("admin chats need the admin pages' access; they get the admin instructions, lookups, roles and 50 questions a day", async () => {
    const visitor = await h.browser();
    expect((await visitor.post(CHATS, { scope: "admin" })).status).toBe(401);
    const shopper = (await shopping(h).shopper()).browser;
    const refused = await shopper.post(CHATS, { scope: "admin" });
    expect(refused.status).toBe(403);
    expect(refused.body.error.details).toMatchObject({ reason: "not_an_admin" });
    const noTwoStep = await admins(h).admin(["SUPPORT"], { twoFactor: false });
    expect((await noTwoStep.browser.post(CHATS, { scope: "admin" })).body.error.details).toMatchObject({ reason: "two_factor_required" });

    const id = await adminChat(support);
    expect((await support.browser.get("/api/v1/ai/status?scope=admin")).body).toMatchObject({ scope: "admin", available: true, questionsPerDay: 50 });
    h.claude.reply(answer("Hi! Ask me about sales, shipping or stores."));
    const { events } = await ask(support.browser, id, "Hi");
    const req = h.claude.requests[0]!;
    expect(req.system).toBe(ADMIN_SYSTEM);
    expect(req.tools.map((t) => t.name)).toEqual(ADMIN_TOOLS);
    expect((req.messages[0]!.content as { text: string }[])[0]!.text).toContain("This admin's roles: Support.");
    expect(events.at(-1)).toMatchObject({ type: "done", questionsLeftToday: 49, suggestions: ["Late shippers this week?", "Sales by region?", "What's waiting for admins?"] });
  });

  it("roles decide, in code: Moderation can't look at money, applications or users; Finance can look at money", async () => {
    h.claude.reply(
      lookup(toolUse("money", {}), toolUse("applications", {}), toolUse("users_overview", {}), toolUse("moderation_overview", {}), toolUse("marketplace_sales", {})),
      (req) => {
        const [money, apps, users, reports, sales] = toolResults(req).map((r) => resultJson(r));
        expect(money).toMatchObject({ error: "needs_role", role: "Finance" });
        expect(apps).toMatchObject({ error: "needs_role", role: "Support" });
        expect(users).toMatchObject({ error: "needs_role", role: "Support" });
        expect(reports).toHaveProperty("open_reports");
        expect(sales).toHaveProperty("sales");
        return answer("Money needs the Finance role.");
      }
    );
    await ask(moderator.browser, await adminChat(moderator), "Refunds and reports?");

    h.claude.reply(lookup(toolUse("money", {}), toolUse("moderation_overview", {})), (req) => {
      const [money, reports] = toolResults(req).map((r) => resultJson(r));
      expect(money).toHaveProperty("refunds");
      expect(reports).toMatchObject({ error: "needs_role", role: "Moderation" });
      return answer("One refund needs a person.");
    });
    await ask(finance.browser, await adminChat(finance), "Refunds and reports?");
  });

  it("access and roles are checked again on every question: new roles apply at once, a removed admin can't keep asking", async () => {
    const a = await admins(h).admin(["FINANCE"]);
    const id = await adminChat(a);
    h.claude.reply(answer("Hello."));
    await ask(a.browser, id, "Hi");
    await h.db.prisma.user.update({ where: { id: a.user.id }, data: { adminRoles: ["MODERATION"] } });
    h.claude.reply(lookup(toolUse("money", {})), (req) => {
      expect((req.messages.at(-3)!.content as { text: string }[])[0]!.text).toContain("This admin's roles: Moderation.");
      expect(resultJson(toolResults(req)[0]!)).toMatchObject({ error: "needs_role", role: "Finance" });
      return answer("That needs the Finance role.");
    });
    await ask(a.browser, id, "Refunds?");

    await h.db.prisma.user.update({ where: { id: a.user.id }, data: { role: "CUSTOMER", adminRoles: [] } });
    const before = h.claude.requests.length;
    const refused = await ask(a.browser, id, "Still there?");
    expect(refused.res.status).toBe(403);
    expect(refused.res.body.error.details).toMatchObject({ reason: "not_an_admin" });
    expect((await a.browser.get(`${CHATS}/${id}`)).status).toBe(403);
    expect(h.claude.requests).toHaveLength(before);
  });
});

describe("Ask your data for admins: the audit log", () => {
  it("every question is recorded when the answer ends: who, the question, the lookups that ran and the outcome", async () => {
    const id = await adminChat(everything);
    h.claude.reply(lookup(toolUse("shipping_performance", {}), toolUse("marketplace_sales", { group_by: "region" })), lookup(toolUse("marketplace_sales", {})), answer("Here's the week."));
    await ask(everything.browser, id, "Which sellers shipped late this week, and where do orders go?");
    const [row] = await auditRows(id);
    expect(row).toMatchObject({
      actorId: everything.user.id,
      targetType: "ai_conversation",
      targetId: id,
      metadata: { question: "Which sellers shipped late this week, and where do orders go?", lookups: ["shipping_performance", "marketplace_sales"], outcome: "answered" }
    });
    expect(row!.ipAddress).toBeTruthy();

    const page = await support.browser.get("/api/v1/admin/audit?area=ai");
    expect(page.status).toBe(200);
    expect(page.body.items.find((i: { target: { id: string } | null }) => i.target?.id === id)).toMatchObject({
      summary: "Asked Vendora AI: “Which sellers shipped late this week, and where do orders go?” · shipping performance, marketplace sales",
      actor: { id: everything.user.id }
    });

    // A long question is cut to 300 characters; an answer Claude couldn't give is still recorded.
    h.claude.reply(new AiUnavailableError(529, new Error("overloaded")));
    await ask(everything.browser, id, `Sales ${"x".repeat(400)}`);
    const failed = (await auditRows(id)).at(-1)!;
    expect(failed.metadata).toMatchObject({ lookups: [], outcome: "failed" });
    expect(((failed.metadata as { question: string }).question).length).toBeLessThanOrEqual(301);

    // A question refused before anything was looked at (a full chat) leaves no entry.
    await h.db.prisma.aiConversation.update({ where: { id }, data: { questionCount: 20 } });
    expect((await ask(everything.browser, id, "One more?")).res.status).toBe(409);
    expect(await auditRows(id)).toHaveLength(2);
  });

  it("a stopped answer is recorded too, and shopper and seller chats are never audit-logged", async () => {
    const svc = h.assistant();
    const req = { userId: everything.user.id, visitorHash: null, ipKey: "198.51.100.40", ip: "198.51.100.40" };
    const chat = await svc.start(req, { scope: "admin" });
    const turn = await svc.begin(req, chat.id, "Tell me everything");
    const stop = new AbortController();
    h.claude.reply(lookup(toolUse("stores_overview", {})), answer("A very long answer that nobody waits for…"));
    h.claude.onPiece = () => stop.abort();
    await svc.answer(turn, () => {}, stop.signal);
    expect((await auditRows(chat.id))[0]).toMatchObject({ ipAddress: "198.51.100.40", metadata: { lookups: ["stores_overview"], outcome: "stopped" } });

    const shopperChat = await newChat(everything.browser);
    h.claude.reply(answer("Hi!"));
    await ask(everything.browser, shopperChat, "Hi");
    expect(await auditRows(shopperChat)).toEqual([]);
  });
});

describe("Ask your data for admins: the lookups", () => {
  it("marketplace sales match the admin dashboard, with breakdowns by region, category and store as tables", async () => {
    const dash = (await support.browser.get("/api/v1/admin/dashboard")).body as { sales: { gmvCentavos: number }; orders: { count: number } };
    h.claude.reply(
      lookup(toolUse("marketplace_sales", { period: "this_month" }), toolUse("marketplace_sales", { period: "this_month", group_by: "region" }), toolUse("marketplace_sales", { period: "this_month", group_by: "store" }), toolUse("marketplace_sales", { period: "this_month", group_by: "category" })),
      (req) => {
        const [totals, region, store, category] = toolResults(req).map((r) => resultJson(r));
        expect(totals).toMatchObject({ sales: formatPeso(dash.sales.gmvCentavos), orders: dash.orders.count });
        expect(totals).not.toHaveProperty("table_id"); // no breakdown, no table
        for (const r of region!.by_region as { region: string }[]) expect([...REGIONS, "Unknown"]).toContain(r.region);
        expect((store!.by_store as { store: string }[]).map((s) => s.store)).toContain(lateStore.name);
        expect((category!.by_category as unknown[]).length).toBeGreaterThan(0);
        for (const t of [region, store, category]) expect(t!.table_id).toMatch(/^t\d+-\d$/);
        return answer(`By region:\n[[table:${String(region!.table_id)}]]`);
      }
    );
    const { events } = await ask(support.browser, await adminChat(support), "Sales this month by region, store and category?");
    const cards = events.find((e) => e.type === "cards") as unknown as { tables: { title: string; rows: { title: string }[] }[] };
    expect(cards.tables.map((t) => t.title)).toEqual([expect.stringMatching(/^Sales by delivery region · This month/)]);
  });

  it("late shipping counts packages shipped late, late now and cancelled automatically, but not other cancellations", async () => {
    h.claude.reply(lookup(toolUse("shipping_performance", { period: "last_7_days" })), (req) => {
      const r = resultJson<{ stores_most_late: { store: string; packages: number; shipped_late: number; late_now: number; cancelled_automatically: number; late_percent: number }[]; table_id: string }>(toolResults(req)[0]!);
      expect(r.stores_most_late.find((s) => s.store === lateStore.name)).toEqual({ store: lateStore.name, packages: 4, shipped_late: 1, late_now: 1, cancelled_automatically: 1, late_percent: 75 });
      return answer(`[[table:${r.table_id}]]`);
    });
    const { events } = await ask(everything.browser, await adminChat(everything), "Who shipped late?");
    const table = (events.find((e) => e.type === "cards") as unknown as { tables: { rows: { title: string; detail: string; badge: unknown; href: string }[] }[] }).tables[0]!;
    expect(table.rows.find((r) => r.title === lateStore.name)).toEqual({ title: lateStore.name, detail: "75% late · 4 packages", badge: { label: "Warn", tone: "danger" }, href: `/admin/stores/${lateStore.id}` });
  });

  it("stores, applications, users, money and reports match the database, and no person reaches Claude", async () => {
    const prisma = h.db.prisma;
    const [live, pending, accounts, failedRefunds, openReports] = await Promise.all([
      prisma.store.count({ where: { status: "APPROVED" } }),
      prisma.store.count({ where: { status: "PENDING" } }),
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.refund.count({ where: { status: "FAILED" } }),
      prisma.productFlag.count({ where: { status: "OPEN" } })
    ]);
    h.claude.reply(
      lookup(toolUse("stores_overview", {}), toolUse("applications", {}), toolUse("users_overview", {}), toolUse("money", {}), toolUse("moderation_overview", {})),
      async (req) => {
        const [stores, apps, users, money, reports] = toolResults(req).map((r) => resultJson(r));
        expect(stores).toMatchObject({ live, waiting_for_review: pending });
        expect((apps!.waiting as { store: string }[]).map((s) => s.store)).toContain(pendingStore.name);
        expect(users).toMatchObject({ accounts });
        expect(money).toMatchObject({ refunds: { needing_a_person: { count: failedRefunds } }, refunds_needing_a_person: expect.arrayContaining([expect.objectContaining({ order: refundOrder, amount: "₱200" })]) });
        expect(reports!.open_by_reason).toEqual({ counterfeit: 2, misleading: 1 }); // the kept one is decided, not open
        expect(reports).toMatchObject({ open_reports: openReports, reports_kept_in_period: 1, most_reported: [expect.objectContaining({ listing: "AuraSound Pro Wireless Noise-Cancelling Headphones", open_reports: 2 }), expect.objectContaining({ open_reports: 1 })] });
        await expectNoPeople(JSON.stringify(toolResults(req)));
        return answer("All counted.");
      }
    );
    await ask(everything.browser, await adminChat(everything), "Give me the overview.");
  });

  it("lookups take no extra fields (no way to ask for a person's details)", async () => {
    h.claude.reply(lookup(toolUse("users_overview", { email: "maria.santos@example.com" })), (req) => {
      expect(toolResults(req)[0]).toMatchObject({ is_error: true, content: expect.stringMatching(/^Invalid input: .*email/) });
      return answer("I can only count accounts.");
    });
    await ask(support.browser, await adminChat(support), "What's Maria's email?");
  });
});
