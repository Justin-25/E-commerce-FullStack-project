import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Badge } from "@/components/ui/Badge";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { ListSearch } from "../parts/ListSearch";
import { parseListView, tabCount } from "../parts/listView";
import { RecordName, RowChevron } from "../parts/Records";
import { useStores } from "./storesApi";
import { ratingText, STORE_TAB_LABEL, STORE_TABS, storeHref, storesEmptyText, storesHref, storeStatus, type StoreList, type StoreRow, type StoresView } from "./storesState";

/**
 * /admin/stores (Figma "Stores — Desktop", Support only): every live and suspended store, the newest approval first,
 * searched by its name or address, or its owner's name or email. A name opens the store. Applications are on Seller
 * approvals.
 */
export default function StoresPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseListView(params, STORE_TABS), [params]);
  const list = useStores(view);
  const data = list.data;
  if (!data && list.isError) return <AdminLoadError error={list.error} what="the stores" onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <LinkTabs
          label="Stores by status"
          className="min-w-0 lg:flex-1"
          countOnPhones
          tabs={STORE_TABS.map((tab) => ({ key: tab, to: storesHref({ tab, q: view.q, page: 1 }), label: STORE_TAB_LABEL[tab], count: tabCount(data?.counts[tab]), current: tab === view.tab }))}
        />
        <ListSearch label="Search store, owner or email" q={view.q} onSearch={(q) => void navigate(storesHref({ ...view, q, page: 1 }))} />
      </div>
      {data ? <Results view={view} data={data} busy={list.isPlaceholderData} /> : <Loading />}
    </>
  );
}

function Results({ view, data, busy }: { view: StoresView; data: StoreList; busy: boolean }) {
  return (
    <>
      <p role="status" className="sr-only">
        {view.q && !busy ? `${data.totalItems === 1 ? "1 store" : `${data.totalItems} stores`} found` : ""}
      </p>
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("@container flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <Table rows={data.items} back={storesHref(view)} />
          <Cards rows={data.items} back={storesHref(view)} />
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext label="Store pages" page={view.page} totalPages={data.totalPages} href={(page) => storesHref({ ...view, page })} />
          </div>
        </div>
      )}
    </>
  );
}

const LIST_NAME = "Stores, the newest approval first";
const ownerText = (s: StoreRow) => `${s.owner.name} · ${s.owner.email}`;

/** Figma's table: its fixed columns are about 620 px wide plus the store, so it needs a list about 900 px wide (56rem). */
function Table({ rows, back }: { rows: StoreRow[]; back: string }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  const td = "px-2 py-3 type-body-s text-text-primary";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page @min-[56rem]:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{LIST_NAME}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "pl-5")}>
              Store
            </th>
            <th scope="col" className={cn(th, "w-36")}>
              Category
            </th>
            <th scope="col" className={cn(th, "w-22 text-right")}>
              Products
            </th>
            <th scope="col" className={cn(th, "w-30 pl-6")}>
              Rating
            </th>
            <th scope="col" className={cn(th, "w-50")}>
              Status
            </th>
            <th scope="col" className={cn(th, "w-15 pr-5")}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const status = storeStatus({ status: s.status, cause: s.suspendedCause });
            return (
              <tr key={s.id} className="border-b border-border-default last:border-b-0">
                <td className="py-3 pr-2 pl-5">
                  <RecordName to={storeHref(s.id)} back={back} name={s.name} src={s.logoUrl} detail={ownerText(s)} />
                </td>
                <td className={td}>{s.category ?? "—"}</td>
                <td className={cn(td, "text-right")}>{s.products}</td>
                <td className="py-3 pr-2 pl-6 type-body-s text-text-primary">{ratingText(s.rating)}</td>
                <td className="px-2 py-3">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </td>
                <td className="py-3 pr-5 pl-2">
                  <RowChevron to={storeHref(s.id)} back={back} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones and narrow windows (Figma has no phone frame for Admin): a card per store. */
function Cards({ rows, back }: { rows: StoreRow[]; back: string }) {
  return (
    <ul aria-label={LIST_NAME} className="flex flex-col gap-3 @min-[56rem]:hidden">
      {rows.map((s) => {
        const status = storeStatus({ status: s.status, cause: s.suspendedCause });
        return (
          <li key={s.id} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-4">
            <div className="flex items-center justify-between gap-2">
              <RecordName to={storeHref(s.id)} back={back} name={s.name} src={s.logoUrl} detail={ownerText(s)} />
              <RowChevron to={storeHref(s.id)} back={back} />
            </div>
            <div>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="type-body-xs text-text-secondary">{[s.category, s.products === 1 ? "1 product" : `${s.products} products`, ratingText(s.rating)].filter(Boolean).join(" · ")}</p>
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ view, pastTheEnd }: { view: StoresView; pastTheEnd: boolean }) {
  if (pastTheEnd) return <EmptyList icon="store" title={`There's nothing on page ${view.page}`} message="The stores fit on fewer pages." action={{ label: "Go to page 1", to: storesHref({ ...view, page: 1 }) }} />;
  return <EmptyList icon="store" {...storesEmptyText(view)} action={view.q ? { label: "Clear the search", to: storesHref({ ...view, q: "", page: 1 }) } : undefined} />;
}

function Loading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading the stores…
      </p>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
