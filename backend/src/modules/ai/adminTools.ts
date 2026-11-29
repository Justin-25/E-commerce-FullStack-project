import { z } from "zod";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { AdminRole } from "../../generated/prisma/enums.js";
import { formatPeso } from "../../lib/money.js";
import { manilaDate, manilaDayStart, manilaTime } from "../orders/deadlines.js";
import { manilaDay } from "../stores/visits.js";
import { percentChange, periodInput, periodRange, type Period } from "./periods.js";
import { defineTool, TABLE_ROWS, WithTable, type AiTool, type TableRow, type ToolContext } from "./tools.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const ROLE_NAME: Record<AdminRole, string> = { SUPPORT: "Support", FINANCE: "Finance", MODERATION: "Moderation" };
const PAID = Prisma.sql`so.status NOT IN ('CANCELLED', 'AWAITING_PAYMENT')`;

const peso = formatPeso;
const day = (at: Date) => manilaDate.format(at);
const shortDay = (iso: string) => manilaDate.format(new Date(`${iso}T04:00:00.000Z`));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

/** Admin lookups only run in an admin chat, whose admin and roles were checked in the database for this question. */
function rolesOf(ctx: ToolContext): AdminRole[] {
  if (!ctx.adminRoles) throw new Error("an admin lookup ran outside an admin chat");
  return ctx.adminRoles;
}

/** The same rule as the admin pages: money for Finance, reports for Moderation, applications and users for Support. */
function missingRole(ctx: ToolContext, role: AdminRole) {
  if (rolesOf(ctx).includes(role)) return null;
  return { error: "needs_role", role: ROLE_NAME[role], message: `This needs the ${ROLE_NAME[role]} role, which this admin doesn't have (the admin pages have the same rule).` };
}

function daysBetween(from: Date, to: Date): string[] {
  const out: string[] = [];
  for (let t = manilaDayStart(from).getTime(); t < to.getTime(); t += DAY_MS) out.push(manilaDay(new Date(t)));
  return out;
}

/**
 * "Ask your data" for admins (8b-2): read-only totals over the whole marketplace. Store, product and category
 * names and order numbers only, never a person (no buyer, seller or admin names, emails or phones). Lookups
 * for money, reports, applications and users check the admin's roles here, in code.
 */
export function adminTools(deps: { prisma: PrismaClient; now?: () => Date }): AiTool[] {
  const { prisma } = deps;
  const now = () => deps.now?.() ?? new Date();

  return [
    defineTool({
      name: "marketplace_sales",
      description:
        "Marketplace sales for a period (every admin): sales (what buyers paid, items + delivery), orders, packages, Vendora's fees, cancelled packages, against the period before; optionally broken down by day, top-level category, delivery region or store. Breakdowns can be shown as a table.",
      status: "Adding up the marketplace's sales…",
      input: z
        .object({
          period: periodInput,
          group_by: z.enum(["day", "category", "region", "store"]).optional().describe("A breakdown: day (up to 31 days), category, region (where orders are delivered) or store."),
          limit: z.number().int().min(1).max(TABLE_ROWS).optional().describe("Rows in a breakdown (default 10).")
        })
        .strict(),
      async run({ period, group_by, limit }, ctx) {
        rolesOf(ctx);
        const r = periodRange((period ?? "last_7_days") as Period, now());
        const n = limit ?? TABLE_ROWS;
        const totals = await prisma.$queryRaw<{ current: boolean; sales: bigint; orders: number; packages: number; fees: bigint; cancelled: number }[]>`
            SELECT o."placedAt" >= ${r.from} AS current,
                   coalesce(sum(so."subtotalCentavos" + so."deliveryCentavos") FILTER (WHERE so.status <> 'CANCELLED'), 0)::bigint AS sales,
                   count(DISTINCT o.id) FILTER (WHERE so.status <> 'CANCELLED')::int AS orders,
                   count(*) FILTER (WHERE so.status <> 'CANCELLED')::int AS packages,
                   coalesce(sum(so."platformFeeCentavos") FILTER (WHERE so.status <> 'CANCELLED'), 0)::bigint AS fees,
                   count(*) FILTER (WHERE so.status = 'CANCELLED')::int AS cancelled
            FROM seller_orders so JOIN orders o ON o.id = so."orderId"
            WHERE so.status <> 'AWAITING_PAYMENT'
              AND ((o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}) OR (o."placedAt" >= ${r.previousFrom} AND o."placedAt" < ${r.previousTo}))
            GROUP BY 1`;
        const cur = totals.find((t) => t.current);
        const prev = totals.find((t) => !t.current);
        const sales = Number(cur?.sales ?? 0);
        const data: Record<string, unknown> = {
          period: r.label,
          sales: peso(sales),
          orders: cur?.orders ?? 0,
          packages: cur?.packages ?? 0,
          vendora_fees: peso(Number(cur?.fees ?? 0)),
          cancelled_packages: cur?.cancelled ?? 0,
          period_before: { sales: peso(Number(prev?.sales ?? 0)), orders: prev?.orders ?? 0, sales_change_percent: percentChange(sales, Number(prev?.sales ?? 0)) },
          note: "Sales are what buyers paid for paid packages (items and delivery); cancelled packages are left out."
        };
        if (!group_by) return data;

        if (group_by === "day") {
          const rows = await prisma.$queryRaw<{ day: string; sales: bigint; orders: number }[]>`
            SELECT to_char(o."placedAt" AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS day, coalesce(sum(so."subtotalCentavos" + so."deliveryCentavos"), 0)::bigint AS sales, count(DISTINCT o.id)::int AS orders
            FROM seller_orders so JOIN orders o ON o.id = so."orderId"
            WHERE ${PAID} AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to} GROUP BY 1`;
          const byDay = new Map(rows.map((d) => [d.day, d]));
          return { ...data, by_day: daysBetween(r.from, r.to).slice(-31).map((d) => ({ day: shortDay(d), sales: peso(Number(byDay.get(d)?.sales ?? 0)), orders: byDay.get(d)?.orders ?? 0 })) };
        }

        const rows =
          group_by === "category"
            ? await prisma.$queryRaw<{ name: string; sales: bigint; units: number; href: string | null }[]>`
                SELECT coalesce(parent.name, c.name) AS name, sum(oi.quantity * oi."unitPriceCentavos")::bigint AS sales, sum(oi.quantity)::int AS units, NULL AS href
                FROM order_items oi JOIN seller_orders so ON so.id = oi."sellerOrderId" JOIN orders o ON o.id = so."orderId"
                JOIN products p ON p.id = oi."productId" JOIN categories c ON c.id = p."categoryId" LEFT JOIN categories parent ON parent.id = c."parentId"
                WHERE ${PAID} AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}
                GROUP BY 1 ORDER BY sales DESC, name LIMIT ${n}`
            : group_by === "region"
              ? await prisma.$queryRaw<{ name: string; sales: bigint; units: number; href: string | null }[]>`
                  SELECT coalesce(o."shippingAddress"->>'region', 'Unknown') AS name, sum(so."subtotalCentavos" + so."deliveryCentavos")::bigint AS sales, count(DISTINCT o.id)::int AS units, NULL AS href
                  FROM seller_orders so JOIN orders o ON o.id = so."orderId"
                  WHERE ${PAID} AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}
                  GROUP BY 1 ORDER BY sales DESC, name LIMIT ${n}`
              : await prisma.$queryRaw<{ name: string; sales: bigint; units: number; href: string | null }[]>`
                  SELECT s.name, sum(so."subtotalCentavos" + so."deliveryCentavos")::bigint AS sales, count(*)::int AS units, '/admin/stores/' || s.id AS href
                  FROM seller_orders so JOIN orders o ON o.id = so."orderId" JOIN stores s ON s.id = so."storeId"
                  WHERE ${PAID} AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}
                  GROUP BY s.id, s.name ORDER BY sales DESC, s.name LIMIT ${n}`;
        const total = rows.reduce((t, x) => t + Number(x.sales), 0);
        const unit = group_by === "category" ? "item" : "order";
        const label = { category: "category", region: "delivery region", store: "store" }[group_by];
        return new WithTable(
          { ...data, [`by_${group_by}`]: rows.map((x) => ({ [group_by]: x.name, sales: peso(Number(x.sales)), [`${unit}s`]: x.units, share_percent: share(Number(x.sales), total) })) },
          {
            title: `Sales by ${label} · ${r.label}`,
            rows: rows.map((x): TableRow => ({ title: x.name, detail: `${peso(Number(x.sales))} · ${plural(x.units, unit)} · ${share(Number(x.sales), total)}%`, ...(x.href ? { href: x.href } : {}) }))
          }
        );
      }
    }),

    defineTool({
      name: "shipping_performance",
      description:
        "Late shipping in a period (every admin): for packages paid in the period, how many were shipped after their ship-by time, are late right now, or were cancelled automatically for not shipping; the marketplace's late rate and the stores with the highest late rate. Can be shown as a table.",
      status: "Checking late shipping…",
      input: z.object({ period: periodInput, limit: z.number().int().min(1).max(TABLE_ROWS).optional() }).strict(),
      async run({ period, limit }, ctx) {
        rolesOf(ctx);
        const r = periodRange((period ?? "last_7_days") as Period, now());
        const at = now();
        const rows = await prisma.$queryRaw<{ id: string; name: string; packages: number; shippedLate: number; lateNow: number; autoCancelled: number }[]>`
          SELECT s.id, s.name, count(*)::int AS packages,
                 count(*) FILTER (WHERE so."shippedAt" > so."shipBy")::int AS "shippedLate",
                 count(*) FILTER (WHERE so.status = 'PREPARING' AND so."shipBy" < ${at})::int AS "lateNow",
                 count(*) FILTER (WHERE so.status = 'CANCELLED' AND so."cancelReason" = 'NOT_SHIPPED_IN_TIME')::int AS "autoCancelled"
          FROM seller_orders so JOIN orders o ON o.id = so."orderId" JOIN stores s ON s.id = so."storeId"
          WHERE so.status <> 'AWAITING_PAYMENT' AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}
            AND NOT (so.status = 'CANCELLED' AND so."cancelReason" IS DISTINCT FROM 'NOT_SHIPPED_IN_TIME')
          GROUP BY s.id, s.name`;
        const late = (x: (typeof rows)[number]) => x.shippedLate + x.lateNow + x.autoCancelled;
        const all = rows.reduce((t, x) => ({ packages: t.packages + x.packages, late: t.late + late(x) }), { packages: 0, late: 0 });
        const worst = rows
          .filter((x) => late(x) > 0)
          .map((x) => ({ ...x, rate: share(late(x), x.packages) }))
          .sort((a, b) => b.rate - a.rate || late(b) - late(a) || a.name.localeCompare(b.name))
          .slice(0, limit ?? TABLE_ROWS);
        return new WithTable(
          {
            period: r.label,
            packages: all.packages,
            late: all.late,
            late_percent: share(all.late, all.packages),
            how_late_is_counted: "shipped after the ship-by time, not shipped and past it now, or cancelled automatically for not shipping",
            stores_most_late: worst.map((x) => ({ store: x.name, late_percent: x.rate, packages: x.packages, shipped_late: x.shippedLate, late_now: x.lateNow, cancelled_automatically: x.autoCancelled }))
          },
          {
            title: `Late shipping · ${r.label}`,
            rows: worst.map((x): TableRow => ({
              title: x.name,
              detail: `${x.rate}% late · ${plural(x.packages, "package")}`,
              badge: x.rate >= 25 ? { label: "Warn", tone: "danger" } : x.rate >= 10 ? { label: "Warn", tone: "warning" } : { label: "Watch", tone: "neutral" },
              href: `/admin/stores/${x.id}`
            }))
          }
        );
      }
    }),

    defineTool({
      name: "stores_overview",
      description: "Stores (every admin): how many are live, waiting for review, back with the seller, rejected or suspended (and why), approved or submitted in a period, and stores with warnings. Suspended stores can be shown as a table.",
      status: "Counting stores…",
      input: z.object({ period: periodInput }).strict(),
      async run({ period }, ctx) {
        rolesOf(ctx);
        const r = periodRange((period ?? "last_30_days") as Period, now());
        const [byStatus, approved, submitted, warned, suspended] = await Promise.all([
          prisma.store.groupBy({ by: ["status"], where: { status: { not: "DRAFT" } }, _count: { _all: true } }),
          prisma.store.count({ where: { approvedAt: { gte: r.from, lt: r.to } } }),
          prisma.store.count({ where: { submittedAt: { gte: r.from, lt: r.to } } }),
          prisma.store.count({ where: { warningCount: { gt: 0 }, status: { in: ["APPROVED", "SUSPENDED"] } } }),
          prisma.store.findMany({ where: { status: "SUSPENDED" }, orderBy: [{ suspendedAt: "desc" }, { id: "asc" }], take: TABLE_ROWS, select: { id: true, name: true, suspendedCause: true, suspendedAt: true, suspendedUntil: true } })
        ]);
        const count = (s: string) => byStatus.find((b) => b.status === s)?._count._all ?? 0;
        const CAUSE = { ACCOUNT: "the owner's account is suspended", ADMIN: "suspended by Support", WARNINGS: "two warnings in 90 days (7 days)" } as const;
        const why = (c: keyof typeof CAUSE | null) => (c ? CAUSE[c] : "suspended");
        return new WithTable(
          {
            live: count("APPROVED"),
            waiting_for_review: count("PENDING"),
            changes_requested: count("CHANGES_REQUESTED"),
            rejected: count("REJECTED"),
            suspended: count("SUSPENDED"),
            period: r.label,
            approved_in_period: approved,
            submitted_in_period: submitted,
            stores_with_warnings: warned,
            suspended_stores: suspended.map((s) => ({ store: s.name, why: why(s.suspendedCause), ...(s.suspendedUntil ? { until: manilaTime.format(s.suspendedUntil) } : {}) }))
          },
          {
            title: "Suspended stores",
            rows: suspended.map((s): TableRow => ({
              title: s.name,
              detail: `${why(s.suspendedCause)}${s.suspendedUntil ? ` · until ${day(s.suspendedUntil)}` : s.suspendedAt ? ` · since ${day(s.suspendedAt)}` : ""}`,
              badge: { label: "Suspended", tone: "danger" },
              href: `/admin/stores/${s.id}`
            }))
          }
        );
      }
    }),

    defineTool({
      name: "applications",
      description: "Seller applications (Support role): how many are waiting for review and for how long (oldest first), back with the seller, approved and rejected in a period, and payout accounts waiting to be checked. Waiting applications can be shown as a table.",
      status: "Checking seller applications…",
      input: z.object({ period: periodInput }).strict(),
      async run({ period }, ctx) {
        const refused = missingRole(ctx, "SUPPORT");
        if (refused) return refused;
        const r = periodRange((period ?? "last_30_days") as Period, now());
        const at = now();
        const [waiting, changes, approved, rejected, accounts] = await Promise.all([
          prisma.store.findMany({ where: { status: "PENDING" }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }], select: { id: true, name: true, submittedAt: true, category: { select: { name: true } } } }),
          prisma.store.count({ where: { status: "CHANGES_REQUESTED" } }),
          prisma.store.count({ where: { status: { in: ["APPROVED", "SUSPENDED"] }, approvedAt: { gte: r.from, lt: r.to } } }),
          prisma.store.count({ where: { status: "REJECTED", reviewedAt: { gte: r.from, lt: r.to } } }),
          prisma.payoutAccount.count({ where: { verifiedAt: null, store: { status: { in: ["APPROVED", "SUSPENDED"] } } } })
        ]);
        const days = (d: Date | null) => (d ? Math.floor((at.getTime() - d.getTime()) / DAY_MS) : 0);
        const list = waiting.slice(0, TABLE_ROWS);
        return new WithTable(
          {
            waiting_for_review: waiting.length,
            oldest_waiting_days: waiting[0] ? days(waiting[0].submittedAt) : null,
            changes_requested: changes,
            period: r.label,
            approved_in_period: approved,
            rejected_in_period: rejected,
            payout_accounts_to_check: accounts,
            waiting: list.map((s) => ({ store: s.name, category: s.category?.name ?? null, submitted: s.submittedAt ? day(s.submittedAt) : null, waiting_days: days(s.submittedAt) }))
          },
          {
            title: "Waiting for review",
            rows: list.map((s): TableRow => ({
              title: s.name,
              detail: `waiting ${plural(days(s.submittedAt), "day")}${s.category ? ` · ${s.category.name}` : ""}`,
              ...(days(s.submittedAt) >= 2 ? { badge: { label: "Overdue", tone: "warning" as const } } : {}),
              href: `/admin/approvals/${s.id}`
            }))
          }
        );
      }
    }),

    defineTool({
      name: "users_overview",
      description: "Accounts (Support role), counts only: shoppers, sellers and admins, sign-ups in a period (and each day up to 31 days), how many verified their email or use two-step verification, and suspended accounts. Never a name or email.",
      status: "Counting accounts…",
      input: z.object({ period: periodInput }).strict(),
      async run({ period }, ctx) {
        const refused = missingRole(ctx, "SUPPORT");
        if (refused) return refused;
        const r = periodRange((period ?? "last_7_days") as Period, now());
        const live = { deletedAt: null };
        const [byRole, signups, verified, twoStep, suspended, total, perDay] = await Promise.all([
          prisma.user.groupBy({ by: ["role"], where: live, _count: { _all: true } }),
          prisma.user.count({ where: { ...live, createdAt: { gte: r.from, lt: r.to } } }),
          prisma.user.count({ where: { ...live, emailVerifiedAt: { not: null } } }),
          prisma.user.count({ where: { ...live, twoFactorEnabledAt: { not: null } } }),
          prisma.user.count({ where: { ...live, status: "SUSPENDED" } }),
          prisma.user.count({ where: live }),
          prisma.$queryRaw<{ day: string; n: number }[]>`
            SELECT to_char("createdAt" AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM users
            WHERE "deletedAt" IS NULL AND "createdAt" >= ${r.from} AND "createdAt" < ${r.to} GROUP BY 1`
        ]);
        const role = (x: string) => byRole.find((b) => b.role === x)?._count._all ?? 0;
        const byDay = new Map(perDay.map((d) => [d.day, d.n]));
        const days = daysBetween(r.from, r.to);
        return {
          accounts: total,
          shoppers: role("CUSTOMER"),
          sellers: role("SELLER"),
          admins: role("ADMIN"),
          period: r.label,
          sign_ups_in_period: signups,
          ...(days.length > 1 && days.length <= 31 ? { sign_ups_per_day: days.map((d) => ({ day: shortDay(d), sign_ups: byDay.get(d) ?? 0 })) } : {}),
          email_verified_percent: share(verified, total),
          two_step_on_percent: share(twoStep, total),
          suspended_accounts: suspended
        };
      }
    }),

    defineTool({
      name: "money",
      description:
        "Payouts and refunds (Finance role): payouts being sent, paid and failed in a period, refunds waiting, sent (and how) and failed (needing a person), and Vendora's fees on the period's sales. Refunds needing a person can be shown as a table.",
      status: "Checking payouts and refunds…",
      input: z.object({ period: periodInput }).strict(),
      async run({ period }, ctx) {
        const refused = missingRole(ctx, "FINANCE");
        if (refused) return refused;
        const r = periodRange((period ?? "last_30_days") as Period, now());
        const [processing, paid, failed, refunds, sentVia, stuck, [fees]] = await Promise.all([
          prisma.payout.aggregate({ where: { status: "PROCESSING" }, _count: { _all: true }, _sum: { amountCentavos: true } }),
          prisma.payout.aggregate({ where: { status: "PAID", paidAt: { gte: r.from, lt: r.to } }, _count: { _all: true }, _sum: { amountCentavos: true } }),
          prisma.payout.count({ where: { status: "FAILED", updatedAt: { gte: r.from, lt: r.to } } }),
          prisma.refund.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amountCentavos: true } }),
          prisma.refund.groupBy({ by: ["sentVia"], where: { status: "SENT", sentAt: { gte: r.from, lt: r.to } }, _count: { _all: true }, _sum: { amountCentavos: true } }),
          prisma.refund.findMany({
            where: { status: "FAILED" },
            orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
            take: TABLE_ROWS,
            select: { id: true, amountCentavos: true, updatedAt: true, sellerOrder: { select: { order: { select: { orderNumber: true } } } } }
          }),
          prisma.$queryRaw<{ fees: bigint }[]>`
            SELECT coalesce(sum(so."platformFeeCentavos"), 0)::bigint AS fees FROM seller_orders so JOIN orders o ON o.id = so."orderId"
            WHERE ${PAID} AND o."placedAt" >= ${r.from} AND o."placedAt" < ${r.to}`
        ]);
        const refund = (s: string) => refunds.find((x) => x.status === s);
        const VIA = { PAYMONGO_API: "automatically through PayMongo", PAYMONGO_DASHBOARD: "by hand in PayMongo's dashboard", OTHER_TRANSFER: "by another transfer" } as const;
        const orderOf = (x: (typeof stuck)[number]) => (x.sellerOrder ? `VD-${x.sellerOrder.order.orderNumber}` : null);
        return new WithTable(
          {
            payouts: {
              being_sent: { count: processing._count._all, amount: peso(processing._sum.amountCentavos ?? 0) },
              period: r.label,
              paid_in_period: { count: paid._count._all, amount: peso(paid._sum.amountCentavos ?? 0) },
              failed_in_period: failed
            },
            refunds: {
              waiting_or_retrying: { count: refund("PENDING")?._count._all ?? 0, amount: peso(refund("PENDING")?._sum.amountCentavos ?? 0) },
              needing_a_person: { count: refund("FAILED")?._count._all ?? 0, amount: peso(refund("FAILED")?._sum.amountCentavos ?? 0) },
              sent_in_period: sentVia.map((v) => ({ how: v.sentVia ? VIA[v.sentVia] : "sent", count: v._count._all, amount: peso(v._sum.amountCentavos ?? 0) }))
            },
            vendora_fees_in_period: peso(Number(fees?.fees ?? 0)),
            refunds_needing_a_person: stuck.map((x) => ({ order: orderOf(x), amount: peso(x.amountCentavos), since: day(x.updatedAt) }))
          },
          {
            title: "Refunds needing a person",
            rows: stuck.map((x): TableRow => ({ title: orderOf(x) ? `#${orderOf(x)}` : "Refund", detail: `${peso(x.amountCentavos)} · failed since ${day(x.updatedAt)}`, badge: { label: "Needs a person", tone: "danger" }, href: "/admin/money/refunds" }))
          }
        );
      }
    }),

    defineTool({
      name: "moderation_overview",
      description:
        "Reported listings (Moderation role): shoppers' open reports by reason and how many come from buyers, the most-reported listings, Vendora AI's open flags (listings its checks found risky) by reason, decisions in a period (kept, removed, for reports and AI flags apart), warnings given and stores suspended for warnings. The most-reported listings can be shown as a table.",
      status: "Checking reported listings…",
      input: z.object({ period: periodInput }).strict(),
      async run({ period }, ctx) {
        const refused = missingRole(ctx, "MODERATION");
        if (refused) return refused;
        const r = periodRange((period ?? "last_30_days") as Period, now());
        const [byReason, fromBuyers, top, decided, removed, warnings, suspendedForWarnings, aiOpen] = await Promise.all([
          prisma.productFlag.groupBy({ by: ["reason"], where: { status: "OPEN", source: "BUYER_REPORT" }, _count: { _all: true } }),
          prisma.productFlag.count({ where: { status: "OPEN", source: "BUYER_REPORT", orderId: { not: null } } }),
          prisma.$queryRaw<{ id: string; title: string; store: string; reports: number }[]>`
            SELECT p.id, p.title, s.name AS store, count(*)::int AS reports
            FROM product_flags f JOIN products p ON p.id = f."productId" JOIN stores s ON s.id = p."storeId"
            WHERE f.status = 'OPEN' AND f.source = 'BUYER_REPORT' GROUP BY p.id, p.title, s.name ORDER BY reports DESC, p.title LIMIT ${TABLE_ROWS}`,
          prisma.productFlag.groupBy({ by: ["source", "status"], where: { status: { not: "OPEN" }, resolvedAt: { gte: r.from, lt: r.to } }, _count: { _all: true } }),
          prisma.product.count({ where: { removedAt: { gte: r.from, lt: r.to } } }),
          prisma.storeWarning.count({ where: { createdAt: { gte: r.from, lt: r.to }, withdrawnAt: null } }),
          prisma.store.count({ where: { status: "SUSPENDED", suspendedCause: "WARNINGS" } }),
          prisma.productFlag.groupBy({ by: ["reason"], where: { status: "OPEN", source: "AI" }, _count: { _all: true } })
        ]);
        const REASON: Record<string, string> = { COUNTERFEIT: "counterfeit", MISLEADING: "misleading", PROHIBITED: "prohibited item", MISSING_PERMIT: "missing permit", OFFENSIVE: "offensive", OTHER: "something else", AI_DECLINED: "AI couldn't check it" };
        const flags = (source: "BUYER_REPORT" | "AI", s: string) => decided.find((d) => d.source === source && d.status === s)?._count._all ?? 0;
        return new WithTable(
          {
            open_reports: byReason.reduce((n, x) => n + x._count._all, 0),
            open_by_reason: Object.fromEntries(byReason.map((x) => [REASON[x.reason] ?? x.reason, x._count._all])),
            open_from_buyers: fromBuyers,
            most_reported: top.map((x) => ({ listing: x.title, store: x.store, open_reports: x.reports })),
            period: r.label,
            open_ai_flags: aiOpen.reduce((n, x) => n + x._count._all, 0),
            open_ai_flags_by_reason: Object.fromEntries(aiOpen.map((x) => [REASON[x.reason] ?? x.reason, x._count._all])),
            reports_kept_in_period: flags("BUYER_REPORT", "KEPT"),
            reports_closed_by_removal_in_period: flags("BUYER_REPORT", "REMOVED"),
            ai_flags_kept_in_period: flags("AI", "KEPT"),
            ai_flags_closed_by_removal_in_period: flags("AI", "REMOVED"),
            listings_removed_in_period: removed,
            warnings_in_period: warnings,
            stores_suspended_for_warnings_now: suspendedForWarnings
          },
          {
            title: "Most-reported listings",
            rows: top.map((x): TableRow => ({ title: x.title, detail: `${x.store} · ${plural(x.reports, "open report")}`, badge: x.reports >= 3 ? { label: "Review", tone: "danger" } : { label: "Open", tone: "warning" }, href: `/admin/moderation/${x.id}` }))
          }
        );
      }
    })
  ];
}
