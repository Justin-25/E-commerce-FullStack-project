import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { formatDayTime } from "@/lib/time";
import { LoadError } from "@/pages/account/security/parts";
import { Thumb } from "@/pages/orders/OrderParts";
import { showingText } from "../products/productsState";
import { downloadOrders, useSellerOrders } from "./ordersApi";
import {
  ALERT_TEXT,
  alertTitle,
  canShip,
  emptyText,
  exportedText,
  itemsText,
  ORDER_TABS,
  ordersHref,
  parseOrdersView,
  shipByText,
  statusBadge,
  TAB_LABEL,
  tabCount,
  type OrderRow,
  type OrdersView,
  type SellerOrderList
} from "./ordersState";

const orderHref = (row: Pick<OrderRow, "id">) => `/seller/orders/${row.id}`;
/** "Ship" opens the order page at its "Ship this order" form (F6c-2). */
const shipHref = (row: Pick<OrderRow, "id">) => `${orderHref(row)}#ship`;

/**
 * /seller/orders (Figma "Seller Orders — Desktop"; the card layout for phones and narrow windows decided 2026-12-11).
 * It opens on "To ship", the most urgent first. The tabs, a search by order number or product and the page live in the
 * address, so Back, reload and shared links work (the top bar's search lands here too, in All). The warning counts the
 * orders due today and the late ones. "Export CSV" downloads the tab (and search) as a spreadsheet.
 */
export default function OrdersPage() {
  const [params] = useSearchParams();
  const view = useMemo(() => parseOrdersView(params), [params]);
  const list = useSellerOrders(view);
  const data = list.data;
  const exporting = useExport(view, data?.totalItems);
  return (
    <>
      <PageActions>
        <Button variant="outline" size="m" busy={exporting.busy} onClick={exporting.start}>
          Export CSV
        </Button>
      </PageActions>
      <p role="status" className="sr-only">
        {exporting.said}
      </p>
      {exporting.error && (
        <Alert
          tone="danger"
          role="alert"
          title="We couldn't export your orders"
          action={
            <Button variant="outline" size="s" onClick={exporting.start}>
              Try again
            </Button>
          }
        >
          {exporting.error}
        </Alert>
      )}
      <Filters view={view} counts={data?.counts} />
      {data && <DueAlert alerts={data.alerts} />}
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

/** "Export CSV": busy while the file comes, then read out by name; a failure says why, with Try again. */
function useExport(view: OrdersView, totalItems: number | undefined) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    setError(null);
    downloadOrders(view)
      .then((filename) => setSaid(exportedText(filename, totalItems)))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."))
      .finally(() => setBusy(false));
  };
  return { busy, said, error, start };
}

/** Figma: the tabs; the search (280 wide) beside them on desktops (as on Products), under them on phones. */
function Filters({ view, counts }: { view: OrdersView; counts: SellerOrderList["counts"] | undefined }) {
  const navigate = useNavigate();
  const go = (next: Partial<OrdersView>) => void navigate(ordersHref({ ...view, ...next, page: 1 }));
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() });
  };
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
      <LinkTabs
        label="Order status"
        className="min-w-0 lg:flex-1"
        countOnPhones
        tabs={ORDER_TABS.map((tab) => ({ key: tab, to: ordersHref({ ...view, tab, page: 1 }), label: TAB_LABEL[tab], count: tabCount(tab, counts), current: tab === view.tab }))}
      />
      {/* Keyed by the search, so Back (another search in the address) shows that search in the box. */}
      <form key={view.q} role="search" onSubmit={onSearch} className="lg:w-70 lg:shrink-0 lg:pb-1">
        <SearchInput
          name="q"
          size="s"
          label="Search your orders"
          placeholder="Order number or product"
          defaultValue={view.q}
          maxLength={100}
          enterKeyHint="search"
          onChange={(e) => {
            // Emptied (its × or the keyboard): the tab's orders again.
            if (e.currentTarget.value === "" && view.q) go({ q: "" });
          }}
        />
      </form>
    </div>
  );
}

/** Figma's warning: what's due today and what's late, for the whole store (hidden when nothing is). */
function DueAlert({ alerts }: { alerts: SellerOrderList["alerts"] }) {
  const title = alertTitle(alerts);
  if (!title) return null;
  return (
    <Alert tone="warning" title={title}>
      {ALERT_TEXT}
    </Alert>
  );
}

function Results({ view, data, busy }: { view: OrdersView; data: SellerOrderList; busy: boolean }) {
  return (
    <>
      {view.q && (
        <p role="status" className="sr-only">
          {busy ? "" : `${data.totalItems === 1 ? "1 order" : `${data.totalItems} orders`} found`}
        </p>
      )}
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <OrderTable rows={data.items} tab={view.tab} />
          <OrderCards rows={data.items} />
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext view={view} totalPages={data.totalPages} />
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Figma's table: Order, Placed, Customer, Items, Total, Ship by, Status, and Ship (still to ship) or Details. Ship by is
 * 120 px, not Figma's 100, so "Tomorrow, 6 PM" fits on one line (decided 2026-12-11, for F6e).
 */
function OrderTable({ rows, tab }: { rows: OrderRow[]; tab: OrdersView["tab"] }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const now = new Date();
  // The fixed columns are 820 px wide plus the items: the table needs a list about 930 px wide (58rem); narrower, cards.
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[58rem]:block">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Your orders: {TAB_LABEL[tab]}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "w-25 pl-5 text-left")}>
              Order
            </th>
            <th scope="col" className={cn(th, "w-32.5 text-left")}>
              Placed
            </th>
            <th scope="col" className={cn(th, "w-35 text-left")}>
              Customer
            </th>
            <th scope="col" className={cn(th, "text-left")}>
              Items
            </th>
            <th scope="col" className={cn(th, "w-22.5 text-right")}>
              Total
            </th>
            <th scope="col" className={cn(th, "w-30 text-left")}>
              Ship by
            </th>
            <th scope="col" className={cn(th, "w-37.5 text-left")}>
              Status
            </th>
            <th scope="col" className={cn(th, "w-22.5 pr-5")}>
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const items = itemsText(r.items);
            const status = statusBadge(r);
            const shipBy = shipByText(r, now);
            return (
              <tr key={r.id} className="border-b border-border-default last:border-b-0">
                <td className="py-3.5 pr-2 pl-5">
                  <Link to={orderHref(r)} className="type-label-s text-text-primary hover:underline">
                    #{r.number}
                  </Link>
                </td>
                <td className="px-2 py-3.5 type-body-xs text-text-secondary">{formatDayTime(r.placedAt, now)}</td>
                <td className="px-2 py-3.5">
                  <p className="truncate type-label-s text-text-primary">{r.customer.name}</p>
                  <p className="truncate type-body-xs text-text-secondary">{r.customer.city}</p>
                </td>
                <td className="px-2 py-3.5">
                  <p className="line-clamp-2 type-label-s text-text-primary">{items.main}</p>
                  <p className="type-body-xs text-text-secondary">{items.units}</p>
                </td>
                <td className="px-2 py-3.5 text-right type-body-s text-text-primary">{peso(r.subtotalCentavos)}</td>
                <td className={cn("whitespace-nowrap px-2 py-3.5", shipBy === "—" ? "type-body-xs text-text-secondary" : "type-label-s text-text-primary")}>{shipBy}</td>
                <td className="px-2 py-3.5">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </td>
                <td className="py-3.5 pr-5 pl-2 text-right">
                  <RowAction row={r} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Figma: an Outline "Ship" (truck) while it's to ship, a Ghost "Details" after. Named with the order for screen readers. */
function RowAction({ row, className }: { row: OrderRow; className?: string }) {
  const which = <span className="sr-only"> order #{row.number}</span>;
  return canShip(row) ? (
    <ButtonLink to={shipHref(row)} variant="outline" size="s" icon="truck" className={className}>
      Ship{which}
    </ButtonLink>
  ) : (
    <ButtonLink to={orderHref(row)} variant="ghost" size="s" className={className}>
      Details<span className="sr-only"> of</span>
      {which}
    </ButtonLink>
  );
}

/** Phones and narrow windows (decided 2026-12-11): a card per order; the order number opens it (the whole card is its target). */
function OrderCards({ rows }: { rows: OrderRow[] }) {
  const now = new Date();
  return (
    <ul className="flex flex-col gap-3 @min-[58rem]:hidden">
      {rows.map((r) => {
        const items = itemsText(r.items);
        const status = statusBadge(r);
        const ship = canShip(r);
        return (
          <li key={r.id} className="relative flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <Link
                  to={orderHref(r)}
                  className="type-label-m text-text-primary outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-border-focus"
                >
                  #{r.number}
                </Link>
                <p className="type-body-xs text-text-secondary">Placed {formatDayTime(r.placedAt, now)}</p>
              </div>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <div className="flex items-center gap-3">
              <Thumb url={r.items.first.imageUrl} className="size-12" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="line-clamp-2 type-label-s text-text-primary">{items.main}</p>
                <p className="type-body-xs text-text-secondary">{items.units}</p>
              </div>
              <p className="shrink-0 type-label-m text-text-primary">{peso(r.subtotalCentavos)}</p>
            </div>
            <div className="flex items-center gap-3 border-t border-border-default pt-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="truncate type-body-xs text-text-secondary">
                  <span className="type-label-s text-text-primary">{r.customer.name}</span> · {r.customer.city}
                </p>
                {ship && (
                  <p className="type-body-xs text-text-secondary">
                    Ship by <span className={cn("type-label-s", r.late ? "text-text-danger" : "text-text-primary")}>{shipByText(r, now)}</span>
                  </p>
                )}
              </div>
              {ship ? <RowAction row={r} className="relative z-10 shrink-0" /> : <Icon name="chevron-right" size={18} className="shrink-0 text-icon-secondary" />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** "Previous" and "Next" (links: each page has its own address). */
function PrevNext({ view, totalPages }: { view: OrdersView; totalPages: number }) {
  if (totalPages <= 1) return null;
  const edge = (page: number, text: string, icon: "chevron-left" | "chevron-right", on: boolean) =>
    on ? (
      <ButtonLink to={ordersHref({ ...view, page })} variant="outline" size="s" icon={icon === "chevron-left" ? icon : undefined} trailingIcon={icon === "chevron-right" ? icon : undefined}>
        {text}
      </ButtonLink>
    ) : (
      <span aria-disabled="true" className={cn(buttonClass({ variant: "outline", size: "s" }), "pointer-events-none text-text-muted")}>
        {text}
      </span>
    );
  return (
    <nav aria-label="Order pages" className="flex gap-2">
      {edge(view.page - 1, "Previous", "chevron-left", view.page > 1)}
      {edge(view.page + 1, "Next", "chevron-right", view.page < totalPages)}
    </nav>
  );
}

function Empty({ view, pastTheEnd }: { view: OrdersView; pastTheEnd: boolean }) {
  const text = pastTheEnd ? { title: `There's nothing on page ${view.page}`, message: "Your orders fit on fewer pages." } : emptyText(view);
  return (
    <section aria-labelledby="orders-empty" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="cart" size={26} />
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
      ) : (
        view.tab !== "all" && (
          <ButtonLink to={ordersHref({ tab: "all", q: "", page: 1 })} variant="outline">
            See all orders
          </ButtonLink>
        )
      )}
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        Loading your orders…
      </p>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
