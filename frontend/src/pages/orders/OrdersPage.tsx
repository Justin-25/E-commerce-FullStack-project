import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink, IconButton } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { LoadError } from "@/pages/account/security/parts";
import { fetchOrder, orderKey, paymentPath, type Order, type OrderPackage } from "@/pages/checkout/checkoutApi";
import { BuyAgainButton, Thumb } from "./OrderParts";
import { useOrders } from "./ordersApi";
import { syncReviewCounts } from "./reviewsApi";
import { WriteReviewButton, WriteReviewModal } from "./ReviewModals";
import { itemsToReview, packageToReview, writeButtonId, type OrderItem } from "./reviewsState";
import {
  cardActions,
  emptyText,
  itemsText,
  ORDER_TABS,
  orderCount,
  ordersHref,
  PACKAGE_STATUS,
  packageNote,
  parseOrdersView,
  placedLine,
  tabText,
  type CardPackage,
  type OrderCard,
  type OrderList,
  type OrdersView
} from "./ordersState";

/**
 * /orders (Figma "Orders — Desktop / Mobile"): newest first, 10 a page, with the tabs All / To ship / On the way /
 * Delivered and a search by order number or product. The tab, search and page are in the address, so Back and
 * shared links work. Each card shows its packages (one per store) and what can be done: Pay now, Track package, Buy again.
 */
export default function OrdersPage() {
  const [params] = useSearchParams();
  const view = useMemo(() => parseOrdersView(params), [params]);
  const list = useOrders(view);
  const data = list.data;
  return (
    <>
      <title>Your orders · Vendora</title>
      <TitleRow view={view} total={data?.counts.all} />
      <StatusNav view={view} counts={data?.counts} />
      {data ? (
        <Results view={view} data={data} busy={list.isPlaceholderData} />
      ) : list.isError ? (
        <LoadError what="your orders" onRetry={() => void list.refetch()} />
      ) : (
        <Loading />
      )}
    </>
  );
}

/** "Your orders", how many, and the search (Figma: beside the title on desktop, behind a search button on phones). */
function TitleRow({ view, total }: { view: OrdersView; total: number | undefined }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const shown = open || view.q !== "";
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  const search = (q: string) => void navigate(ordersHref({ tab: view.tab, q: q.trim(), page: 1 }));
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    search(String(new FormData(e.currentTarget).get("q") ?? ""));
  };
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-3 lg:gap-x-3">
      <Link
        to="/account"
        aria-label="Back to Account"
        className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted lg:hidden"
      >
        <Icon name="chevron-left" size={20} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="type-heading-h4 text-text-primary lg:type-heading-h1">Your orders</h1>
        {total !== undefined && total > 0 && <p className="hidden type-body-s text-text-secondary lg:block">{orderCount(total)}</p>}
      </div>
      <IconButton icon="search" label="Search your orders" variant="ghost" className="lg:hidden" aria-expanded={shown} aria-controls="orders-search" onClick={() => setOpen((o) => !o)} />
      {/* Keyed by the search, so Back (another search in the address) shows that search in the box. */}
      <form key={view.q} id="orders-search" role="search" onSubmit={onSubmit} className={cn("w-full lg:w-80", !shown && "max-lg:hidden")}>
        <SearchInput
          ref={field}
          name="q"
          label="Search your orders"
          placeholder="Search by order number or product"
          defaultValue={view.q}
          maxLength={100}
          enterKeyHint="search"
          onChange={(e) => {
            // Emptied (its × or the keyboard): all the tab's orders again.
            if (e.currentTarget.value === "" && view.q) search("");
          }}
        />
      </form>
    </div>
  );
}

// Figma: tabs with an underline on desktop, round chips on phones. Links (each is an address), not tab panels.
const TAB = "inline-flex h-9 items-center whitespace-nowrap rounded-full px-3.5 type-label-m lg:h-auto lg:rounded-none lg:px-0 lg:py-3";
const TAB_OFF =
  "bg-bg-page text-text-primary inset-ring inset-ring-border-default hover:bg-bg-subtle lg:bg-transparent lg:inset-ring-0 lg:type-body-s lg:text-text-secondary lg:hover:bg-transparent lg:hover:text-text-primary";
const TAB_ON = "bg-bg-inverse text-text-inverse lg:bg-transparent lg:text-text-primary lg:shadow-[inset_0_-2px_0_var(--color-border-focus)]";

function StatusNav({ view, counts }: { view: OrdersView; counts: OrderList["counts"] | undefined }) {
  return (
    <nav aria-label="Order status">
      <ul className="flex gap-2 overflow-x-auto [scrollbar-width:none] lg:gap-7 lg:shadow-[inset_0_-1px_0_var(--color-border-default)]">
        {ORDER_TABS.map((tab) => {
          const on = tab === view.tab;
          const label = tabText(tab, counts, false);
          const withCount = tabText(tab, counts, true);
          return (
            <li key={tab} className="shrink-0">
              <Link to={ordersHref({ tab, q: view.q, page: 1 })} aria-current={on ? "page" : undefined} className={cn(TAB, on ? TAB_ON : TAB_OFF)}>
                {label}
                {/* A flex item drops its leading space on screen, so the gap is a margin (the space stays for screen readers). */}
                {withCount !== label && <span className="ml-1 max-lg:hidden">{withCount.slice(label.length)}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * "Write a review" on Your orders. A card lists only its first 3 items (without their ids), so the whole order is asked
 * for first; the Modal then covers the first package with something still to review. The page keeps the Modal, not the
 * card: once everything is reviewed the card's button goes, and the thanks must stay on screen.
 */
function useWriteFromList() {
  const client = useQueryClient();
  const opened = useRef(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [target, setTarget] = useState<{ key: number; order: Order; pkg: OrderPackage; items: OrderItem[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [allDone, setAllDone] = useState(false);
  const lastOrder = useRef<string | null>(null);

  // Once a Modal has closed: if the card's button went (nothing left to review), focus goes to the order's title.
  useEffect(() => {
    const id = lastOrder.current;
    if (open || allDone || !id) return;
    if (!document.getElementById(writeButtonId(id))) document.getElementById(`order-${id}`)?.focus();
  }, [open, allDone]);

  const start = async (orderId: string) => {
    if (busyId) return;
    setError(null);
    setBusyId(orderId);
    try {
      const order = await client.fetchQuery({ queryKey: orderKey(orderId), queryFn: () => fetchOrder(orderId), staleTime: 0, retry: false });
      // The card's counts come from the order just asked for (another tab may have changed them).
      syncReviewCounts(client, order);
      lastOrder.current = orderId;
      const pkg = packageToReview(order);
      if (pkg) {
        // A new key each time, so the Modal starts empty.
        setTarget({ key: ++opened.current, order, pkg, items: itemsToReview(pkg) });
        setOpen(true);
      } else {
        // Reviewed in another tab meanwhile: the card's button has just gone, so this is said in a Modal (CLAUDE.md).
        setAllDone(true);
      }
    } catch (err) {
      setError({ id: orderId, message: err instanceof Error ? err.message : "Something went wrong. Please try again." });
    } finally {
      setBusyId(null);
    }
  };

  const modal = (
    <>
      {target && <WriteReviewModal key={target.key} open={open} onOpenChange={setOpen} order={target.order} pkg={target.pkg} items={target.items} />}
      <Modal
        open={allDone}
        onOpenChange={setAllDone}
        title="Already reviewed"
        description="Everything in this order has a review already. You can see and edit your reviews on the order page."
      />
    </>
  );
  return { start, busyId, errorFor: (id: string) => (error?.id === id ? error.message : null), modal };
}

type Writer = ReturnType<typeof useWriteFromList>;

function Results({ view, data, busy }: { view: OrdersView; data: OrderList; busy: boolean }) {
  const writer = useWriteFromList();
  return (
    <>
      {view.q && (
        <p role="status" className="sr-only">
          {busy ? "" : `${orderCount(data.totalItems)} found`}
        </p>
      )}
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <>
          <ul aria-busy={busy || undefined} className={cn("flex flex-col gap-3 transition-opacity duration-150 lg:gap-4", busy && "opacity-60")}>
            {data.items.map((o) => (
              <li key={o.id}>
                <OrderCardView order={o} writer={writer} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} label="Order pages" hrefFor={(page) => ordersHref({ ...view, page })} className="pt-2" />
        </>
      )}
      {writer.modal}
    </>
  );
}

/** Figma's order card: number, when and how it was paid, the total; a row per package; the actions. */
function OrderCardView({ order, writer }: { order: OrderCard; writer: Writer }) {
  const titleId = `order-${order.id}`;
  const actions = cardActions(order);
  const details = `/orders/${order.id}`;
  return (
    <article aria-labelledby={titleId} className="overflow-hidden rounded-xl border border-border-default bg-bg-page">
      <div className="flex items-center gap-4 bg-bg-subtle px-3.5 py-3 lg:px-5 lg:py-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* Focusable for after a review: when the card's Write a review button has gone, focus comes here. */}
          <h2 id={titleId} tabIndex={-1} className="type-label-m text-text-primary outline-none">
            Order #{order.number}
          </h2>
          <p className="type-body-xs text-text-secondary">{placedLine(order)}</p>
        </div>
        <p className="shrink-0 type-price-m text-text-primary">
          <span className="sr-only">Total </span>
          {peso(order.totalCentavos)}
        </p>
      </div>
      <ul>
        {order.packages.map((p) => (
          <PackageRow key={p.id} pkg={p} />
        ))}
      </ul>
      <div className="flex flex-wrap items-start gap-2 px-3.5 py-3 lg:px-5 lg:py-3.5">
        {actions.includes("pay") && (
          <ButtonLink to={paymentPath(order.id)} size="s" aria-describedby={titleId}>
            Pay now
          </ButtonLink>
        )}
        {actions.includes("track") && (
          <ButtonLink to={details} size="s" icon="truck" aria-describedby={titleId}>
            Track package
          </ButtonLink>
        )}
        {actions.includes("buyAgain") && <BuyAgainButton order={order} />}
        {actions.includes("review") && (
          <WriteReviewButton
            id={writeButtonId(order.id)}
            busy={writer.busyId === order.id}
            error={writer.errorFor(order.id)}
            onClick={() => void writer.start(order.id)}
            describedBy={titleId}
          />
        )}
        <ButtonLink to={details} variant="outline" size="s" aria-describedby={titleId}>
          View details
        </ButtonLink>
      </div>
    </article>
  );
}

function PackageRow({ pkg }: { pkg: CardPackage }) {
  const status = pkg.status ? PACKAGE_STATUS[pkg.status] : null;
  const note = packageNote(pkg);
  return (
    <li className="flex items-center gap-3.5 border-b border-border-default px-3.5 py-3 lg:px-5 lg:py-4">
      <span className="flex shrink-0 gap-1.5">
        {(pkg.items ?? []).slice(0, 2).map((i, k) => (
          <Thumb key={k} url={i.imageUrl} className={cn("size-13 lg:size-14", k > 0 && "max-lg:hidden")} />
        ))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon name="store" size={14} className="shrink-0 text-icon-secondary" />
          <span className="truncate type-label-s text-text-secondary">{pkg.store?.name}</span>
          {status && <Badge variant={status.variant}>{status.label}</Badge>}
        </span>
        <span className="truncate type-label-s text-text-primary">{itemsText(pkg)}</span>
        {note && <span className={cn("type-body-xs", note.shipped ? "text-text-success" : "text-text-secondary")}>{note.text}</span>}
      </span>
    </li>
  );
}

function Empty({ view, pastTheEnd }: { view: OrdersView; pastTheEnd: boolean }) {
  const text = pastTheEnd ? { title: `There's nothing on page ${view.page}`, message: "Your orders fit on fewer pages." } : emptyText(view);
  return (
    <section aria-labelledby="orders-empty" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="package" size={26} />
      </span>
      <h2 id="orders-empty" className="type-heading-h4 text-text-primary">
        {text.title}
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">{text.message}</p>
      {pastTheEnd ? (
        <ButtonLink to={ordersHref({ ...view, page: 1 })} variant="outline">
          Go to page 1
        </ButtonLink>
      ) : view.q ? (
        <ButtonLink to={ordersHref({ ...view, q: "", page: 1 })} variant="outline">
          Clear search
        </ButtonLink>
      ) : view.tab !== "all" ? (
        <ButtonLink to="/orders" variant="outline">
          See all orders
        </ButtonLink>
      ) : (
        <ButtonLink to="/" variant="primary">
          Start shopping
        </ButtonLink>
      )}
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 lg:gap-4">
      <p role="status" className="sr-only">
        Loading your orders…
      </p>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-48 w-full rounded-xl" />
      ))}
    </div>
  );
}
