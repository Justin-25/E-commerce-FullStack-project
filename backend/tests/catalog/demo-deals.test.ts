import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STORES } from "../../prisma/demo-data.js";
import { nextManilaMidnight, RENEW_WITHIN_MS } from "../../src/modules/catalog/demoDeals.js";
import { HOME_CACHE_KEY } from "../../src/modules/home/home.service.js";
import { createCatalogHarness, type CatalogHarness } from "../support/catalogHarness.js";
import { sellers } from "../support/sellers.js";

let h: CatalogHarness;
let sell: ReturnType<typeof sellers>;
beforeAll(async () => {
  h = await createCatalogHarness();
  sell = sellers(h);
}, 120_000);
afterAll(() => h?.close());

const HOUR = 60 * 60 * 1000;

/** The demo stores' deals: a countdown and a crossed-out regular price. */
const demoDeals = () =>
  h.db.prisma.productVariant.findMany({
    where: { store: { isDemo: true }, compareAtCentavos: { not: null }, saleEndsAt: { not: null } },
    select: { id: true, productId: true, saleEndsAt: true },
    orderBy: { sku: "asc" }
  });
const endAll = async (at: Date) => {
  for (const d of await demoDeals()) await h.db.prisma.productVariant.update({ where: { id: d.id }, data: { saleEndsAt: at } });
};
const endOf = async (id: string) => (await h.db.prisma.productVariant.findUniqueOrThrow({ where: { id }, select: { saleEndsAt: true } })).saleEndsAt;
const prices = async () =>
  (await h.db.prisma.productVariant.findMany({ select: { id: true, priceCentavos: true, compareAtCentavos: true }, orderBy: { id: "asc" } })).map((v) => `${v.id} ${v.priceCentavos} ${v.compareAtCentavos}`);

describe("the next midnight in Manila (UTC+8, no daylight saving)", () => {
  it("is 16:00 UTC, always after the given time", () => {
    expect(nextManilaMidnight(new Date("2026-12-06T15:59:59.999Z")).toISOString()).toBe("2026-12-06T16:00:00.000Z"); // 23:59 in Manila
    expect(nextManilaMidnight(new Date("2026-12-06T16:00:00.000Z")).toISOString()).toBe("2026-12-07T16:00:00.000Z"); // midnight → the next one
    expect(nextManilaMidnight(new Date("2026-12-06T00:00:00.000Z")).toISOString()).toBe("2026-12-06T16:00:00.000Z"); // 08:00 in Manila
    expect(nextManilaMidnight(new Date("2026-12-31T20:00:00.000Z")).toISOString()).toBe("2027-01-01T16:00:00.000Z"); // 04:00 on New Year's Day
  });
});

describe("rolling demo deals", () => {
  it("only the seed's seven stores are demo stores; a new seller's store isn't (even with an example.com email)", async () => {
    const demo = await h.db.prisma.store.findMany({ where: { isDemo: true }, select: { slug: true }, orderBy: { slug: "asc" } });
    expect(demo.map((s) => s.slug)).toEqual(STORES.map((s) => s.slug).sort());
    const s = await sell.seller({ approve: true });
    expect(s.user.email).toMatch(/@example\.com$/);
    expect((await h.db.prisma.store.findUniqueOrThrow({ where: { id: s.store.id }, select: { isDemo: true } })).isDemo).toBe(false);
  });

  it("moves demo deals that ended, or end within the hour, to the next Manila midnight; leaves later ones, prices and real sellers alone", async () => {
    const now = Date.now();
    await endAll(new Date(now + 5 * HOUR));
    const deals = await demoDeals();
    expect(deals.length).toBeGreaterThanOrEqual(3);
    const [ended, endingSoon, later] = deals as [(typeof deals)[0], (typeof deals)[0], (typeof deals)[0]];
    await h.db.prisma.productVariant.update({ where: { id: ended.id }, data: { saleEndsAt: new Date(now - 2 * 24 * HOUR) } });
    await h.db.prisma.productVariant.update({ where: { id: endingSoon.id }, data: { saleEndsAt: new Date(now + 30 * 60_000) } });
    // A crossed-out price without a countdown isn't a deal that ends: it stays without one.
    const noCountdown = await h.db.prisma.productVariant.findFirstOrThrow({ where: { store: { isDemo: true }, compareAtCentavos: { not: null }, saleEndsAt: null }, select: { id: true } });
    // A real seller's deal that ended stays ended.
    const s = await sell.seller({ approve: true });
    const mine = await sell.publish(s.browser, { title: "Pocket Pal Mini Clip Speaker", variants: [{ name: "Black", priceCentavos: 100_000, stock: 5 }] });
    const myVariant = await h.db.prisma.productVariant.findFirstOrThrow({ where: { productId: mine.id }, select: { id: true } });
    const myEnd = new Date(now - 24 * HOUR);
    await h.db.prisma.productVariant.update({ where: { id: myVariant.id }, data: { compareAtCentavos: 150_000, saleEndsAt: myEnd } });
    const pricesBefore = await prices();

    const result = await h.demoDeals().renew();

    expect(result.renewed).toBe(2);
    expect(result.endsAt.toISOString()).toMatch(/T16:00:00\.000Z$/);
    expect(result.endsAt.getTime() - (now + RENEW_WITHIN_MS)).toBeGreaterThan(0);
    expect(result.endsAt.getTime() - (now + RENEW_WITHIN_MS)).toBeLessThanOrEqual(24 * HOUR);
    expect(await endOf(ended.id)).toEqual(result.endsAt);
    expect(await endOf(endingSoon.id)).toEqual(result.endsAt);
    expect(await endOf(later.id)).toEqual(new Date(now + 5 * HOUR));
    expect(await endOf(noCountdown.id)).toBeNull();
    expect(await endOf(myVariant.id)).toEqual(myEnd);
    expect(await prices()).toEqual(pricesBefore); // only end times change, never a price

    // The product page shows the deal again (same pricing rules as everywhere).
    const page = await request(h.app).get(`/api/v1/products/${ended.productId}`);
    const v = (page.body.product.variants as { id: string; saleEndsAt: string | null; compareAtCentavos: number | null }[]).find((x) => x.id === ended.id);
    expect(v?.saleEndsAt).toBe(result.endsAt.toISOString());
    expect(v?.compareAtCentavos).not.toBeNull();

    expect((await h.demoDeals().renew()).renewed).toBe(0); // running it again changes nothing
  });

  it("Home shows the deals again at once: its one-minute cache is emptied after a renewal", async () => {
    await endAll(new Date(Date.now() - HOUR));
    await h.kv.delete(HOME_CACHE_KEY);
    const before = (await request(h.app).get("/api/v1/home")).body;
    expect(before.todaysDeals).toEqual({ endsAt: null, items: [] });

    const { renewed, endsAt } = await h.demoDeals().renew();
    expect(renewed).toBe((await demoDeals()).length);

    const after = (await request(h.app).get("/api/v1/home")).body;
    expect(after.todaysDeals.items.length).toBeGreaterThan(0);
    expect(after.todaysDeals.endsAt).toBe(endsAt.toISOString());
  });
});
