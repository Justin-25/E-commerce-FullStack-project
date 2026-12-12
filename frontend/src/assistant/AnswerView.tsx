import { Fragment } from "react";
import { Link } from "react-router";
import { AddToCartButton } from "@/cart/AddToCartButton";
import { Icon } from "@/components/icons/Icon";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { SQUARE_PHOTO } from "@/lib/photo";
import { orderBadge, statusHead, stepsView } from "@/pages/orders/ordersState";
import { parseAnswer, type Inline } from "./answerText";
import { isRealLink, sourcesLine } from "./chatState";
import type { AiCards } from "./stream";

type Product = AiCards["products"][number];
type Order = AiCards["orders"][number];
type Table = AiCards["tables"][number];
type Tone = NonNullable<Table["rows"][number]["badge"]>["tone"];

/** The answer's text: paragraphs, bullets, bold, links to this site's pages and "Ask your data" tables, drawn piece by piece (never as HTML). */
export function AnswerText({ text, writing, cards }: { text: string; writing: boolean; cards: AiCards | null }) {
  const inline = (parts: Inline[]) =>
    parts.map((p, i) => (
      <Fragment key={i}>
        {p.type === "bold" ? (
          <strong className="font-semibold">{inline(p.parts)}</strong>
        ) : p.type === "link" && (writing || isRealLink(p.to, cards)) ? (
          <Link to={p.to} className="rounded-sm font-semibold text-text-ai underline underline-offset-2">
            {p.text}
          </Link>
        ) : (
          p.text
        )}
      </Fragment>
    ));
  return parseAnswer(text, writing).map((b, i) =>
    b.type === "p" ? (
      <p key={i} className="whitespace-pre-line break-words">
        {inline(b.parts)}
      </p>
    ) : b.type === "ul" ? (
      <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
        {b.items.map((item, k) => (
          <li key={k} className="break-words">
            {inline(item)}
          </li>
        ))}
      </ul>
    ) : (
      // The tables come after the last word; one the answer names but the API didn't send isn't drawn.
      cards?.tables.filter((t) => t.id === b.id).map((t) => <AnswerTable key={t.id} table={t} />)
    )
  );
}

const TONE: Record<Tone, BadgeVariant> = { danger: "danger", warning: "warning", neutral: "neutral", success: "success" };

/** Figma's "AnswerTable": a row a product, order or store, with its status. The rows come from the database (the API builds them), not from the AI. */
function AnswerTable({ table }: { table: Table }) {
  return (
    <ul aria-label={table.title} className="overflow-hidden rounded-lg bg-bg-page inset-ring inset-ring-border-ai">
      {table.rows.map((r, i) => (
        <li key={i} className={cn("relative flex items-center gap-2 px-3 py-2.5", i > 0 && "border-t border-border-default", r.href && "hover:bg-bg-ai-subtle/50")}>
          <span className="flex min-w-0 flex-1 flex-col gap-px">
            {r.href ? (
              // The whole row opens it.
              <Link to={r.href} className="line-clamp-2 type-label-s text-text-primary after:absolute after:inset-0 hover:underline">
                {r.title}
              </Link>
            ) : (
              <span className="line-clamp-2 type-label-s text-text-primary">{r.title}</span>
            )}
            <span className="break-words type-body-xs text-text-secondary">{r.detail}</span>
          </span>
          {r.badge && <Badge variant={TONE[r.badge.tone]}>{r.badge.label}</Badge>}
        </li>
      ))}
    </ul>
  );
}

const count = new Intl.NumberFormat("en-PH");

/**
 * Figma's product answer card: photo, name, rating, price and "Add". A product with several options (size, color) says
 * "View" instead and opens its page. Everything on it comes from the database, not from the answer's text.
 */
function ProductAnswerCard({ product: p }: { product: Product }) {
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg bg-bg-page p-2.5 inset-ring inset-ring-border-default">
      <span className="overflow-hidden rounded-md bg-bg-subtle">{p.image ? <img src={p.image.url} alt="" width={1024} height={1024} loading="lazy" decoding="async" className={SQUARE_PHOTO} /> : <span className="block aspect-square" />}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <Link to={`/products/${p.id}`} className="truncate rounded-sm type-label-s text-text-primary hover:underline">
          {p.title}
        </Link>
        <span className="truncate type-body-xs text-text-secondary">
          {p.ratingCount > 0 && (
            <>
              <span className="sr-only">{`Rated ${p.ratingAvg.toFixed(1)} out of 5, ${count.format(p.ratingCount)} ratings. `}</span>
              <span aria-hidden>{`★ ${p.ratingAvg.toFixed(1)} (${count.format(p.ratingCount)}) · `}</span>
            </>
          )}
          {p.store.name}
        </span>
        <span className="type-price-m text-text-primary">
          <span className="sr-only">Price </span>
          {peso(p.priceCentavos)}
        </span>
      </span>
      {!p.inStock ? (
        <span className="type-body-xs text-text-muted">Sold out</span>
      ) : p.onlyVariantId ? (
        // "contents": the button takes the third column, and a refusal ("only 2 left") a full row under the card's line.
        <AddToCartButton variantId={p.onlyVariantId} title={p.title} size="s" label="Add" className="contents! [&>[role=alert]]:col-span-full" />
      ) : (
        <ButtonLink to={`/products/${p.id}`} size="s" variant="outline" aria-label={`View options: ${p.title}`}>
          View
        </ButtonLink>
      )}
    </li>
  );
}

/** Figma's OrderStatusCard: the order, where each package is (the order page's four steps), when it arrives, who sold it. */
function OrderAnswerCard({ order }: { order: Order }) {
  const badge = orderBadge(order);
  const shipped = order.packages.some((p) => p.status === "SHIPPED");
  return (
    <li className="flex flex-col items-start gap-3 rounded-lg bg-bg-page p-4 inset-ring inset-ring-border-default">
      <p className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
        <Icon name="package" size={18} className="text-icon-primary" />
        <span className="min-w-0 flex-1 whitespace-nowrap type-label-s text-text-primary">
          <span className="max-md:sr-only">Order </span>#{order.number} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
        </span>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </p>
      {order.packages.map((p, i) => {
        const head = statusHead(p);
        const steps = stepsView(p);
        const current = steps.findLastIndex((s) => s.done);
        const moving = p.status === "PREPARING" || p.status === "SHIPPED" || p.status === "DELIVERED";
        return (
          <section key={i} aria-label={`Package from ${p.store.name}`} className={cn("flex w-full flex-col gap-3", i > 0 && "border-t border-border-default pt-3")}>
            {moving && (
              <ol aria-label="Delivery progress" className="grid grid-cols-4">
                {steps.map((s, k) => (
                  <li key={s.label} aria-current={k === current ? "step" : undefined} className="relative flex flex-col items-center gap-1.5 text-center">
                    {k > 0 && <span aria-hidden className={cn("absolute right-1/2 top-[4.5px] h-0.75 w-full", s.done ? "bg-bg-success" : "bg-bg-muted")} />}
                    <span aria-hidden className={cn("relative z-1 size-3 rounded-full", s.done ? "bg-bg-success" : "bg-bg-muted")} />
                    <span className={s.done ? "type-label-xs text-text-primary" : "type-body-xs text-text-muted"}>
                      {s.label}
                      <span className="sr-only">{s.done ? `, ${s.date}` : ", not yet"}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="flex items-start gap-2">
              <Icon name={head.icon} size={18} className={cn("mt-px", head.tone === "success" ? "text-icon-success" : head.tone === "warning" ? "text-icon-warning" : "text-icon-secondary")} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="type-label-m text-text-primary">{head.title}</span>
                <span className="break-words type-body-xs text-text-secondary">{head.detail}</span>
              </span>
            </p>
          </section>
        );
      })}
      <ButtonLink to={`/orders/${order.number}`} size="s" variant="outline" aria-label={`${shipped ? "Track package" : "View order"}: ${order.number}`}>
        {shipped ? "Track package" : "View order"}
      </ButtonLink>
    </li>
  );
}

export function AnswerCards({ cards }: { cards: AiCards }) {
  return (
    <>
      {cards.products.length > 0 && (
        <>
          <ul aria-label="Products in this answer" className="flex flex-col gap-2.5">
            {cards.products.map((p) => (
              <ProductAnswerCard key={p.id} product={p} />
            ))}
          </ul>
          <p className="flex items-start gap-2 type-body-xs text-text-secondary">
            <Icon name="info" size={14} className="mt-px text-icon-secondary" />
            {sourcesLine(cards.products)}
          </p>
        </>
      )}
      {cards.orders.length > 0 && (
        <ul aria-label="Orders in this answer" className="flex flex-col gap-2.5">
          {cards.orders.map((o) => (
            <OrderAnswerCard key={o.id} order={o} />
          ))}
        </ul>
      )}
    </>
  );
}
