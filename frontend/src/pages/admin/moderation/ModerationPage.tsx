import { useMemo } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { ApiError } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { PrevNext } from "@/components/ui/PrevNext";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { showingText } from "@/pages/seller/products/productsState";
import { AdminLoadError } from "../parts/AdminLoadError";
import { EmptyList } from "../parts/EmptyList";
import { ListSearch } from "../parts/ListSearch";
import { tabCount } from "../parts/listView";
import { ListingDetail } from "./ListingDetail";
import { useModerationQueue } from "./moderationApi";
import { BACK_LABEL, emptyText, moderationHref, MODERATION_TABS, ORDER_TEXT, parseView, queueLook, TAB_LABEL, waitingBadges, type ModerationQueue, type ModerationTab, type ModerationView, type QueueRow } from "./moderationState";

/** Room for the queue (400 px) and a listing beside it: Tailwind's `xl:`. */
const SPLIT = "(min-width: 80rem)";

/**
 * /admin/moderation and /admin/moderation/:id (Figma "Product Moderation — Desktop" and "… AI Flags — Desktop",
 * Moderation only), laid out like Seller approvals: wide screens show the queue with one listing beside it (the first,
 * until another is chosen), phones and narrow windows one at a time. The tab, search and page stay in the address.
 */
export default function ModerationPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const view = useMemo(() => parseView(params), [params]);
  const split = useMediaQuery(SPLIT);
  const alone = !split && id !== undefined;
  const list = useModerationQueue(view, !alone);
  const data = list.data;

  const failed = !alone && !data && list.isError;
  // Without the role nothing here works; when only the queue failed, a listing in the address still shows beside it.
  if (failed && (!split || id === undefined || (list.error instanceof ApiError && list.error.status === 403))) {
    return <AdminLoadError error={list.error} what="the listings" onRetry={() => void list.refetch()} />;
  }

  const detail = id !== undefined && (
    <ListingDetail
      key={id}
      productId={id}
      onNext={() => {
        // It left the queue: wide screens open the next one, phones show what's left.
        void navigate(moderationHref(view));
        document.getElementById("main")?.focus();
      }}
    />
  );
  if (alone) {
    return (
      <>
        <ButtonLink to={moderationHref(view)} variant="ghost" size="s" icon="chevron-left" className="self-start">
          {BACK_LABEL[view.tab]}
        </ButtonLink>
        {detail}
      </>
    );
  }

  const badges = waitingBadges(data?.counts);
  return (
    <>
      <PageActions phone={false}>
        {badges.map((b) => (
          <Badge key={b.key} variant={b.variant}>
            {b.label}
          </Badge>
        ))}
      </PageActions>
      <LinkTabs
        label="Listings by status"
        countOnPhones
        tabs={MODERATION_TABS.map((tab) => ({ key: tab, to: moderationHref({ tab, q: "", page: 1 }), label: TAB_LABEL[tab], count: tabCount(data?.counts[tab]), current: tab === view.tab }))}
      />
      {view.tab === "ai" && <Alert tone="info">Vendora AI checks new and changed listings. The ones it flags stay live until you decide here; sellers are never told about AI checks.</Alert>}
      <div className="grid items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        {failed ? <AdminLoadError error={list.error} what="the listings" onRetry={() => void list.refetch()} /> : <Queue view={view} data={data} busy={list.isPlaceholderData} selected={id} />}
        {split && (detail || <FirstOne view={view} data={data} settled={!list.isFetching} />)}
      </div>
    </>
  );
}

/** Wide screens without a listing in the address open the first one (once the queue is the latest). */
function FirstOne({ view, data, settled }: { view: ModerationView; data: ModerationQueue | undefined; settled: boolean }) {
  const first = data?.items[0];
  if (data && settled) return first ? <Navigate to={moderationHref(view, first.product.id)} replace /> : null;
  return <Skeleton className="h-96 rounded-xl" />;
}

/** Figma's left column: a card per listing (the open one has a navy border), with the search above them. */
function Queue({ view, data, busy, selected }: { view: ModerationView; data: ModerationQueue | undefined; busy: boolean; selected: string | undefined }) {
  const navigate = useNavigate();
  return (
    <section aria-label="Listings" className="flex min-w-0 flex-col gap-2.5">
      <ListSearch fill label="Search listing or store" q={view.q} onSearch={(q) => void navigate(moderationHref({ ...view, q, page: 1 }))} />
      {!data ? (
        <div aria-busy="true" className="flex flex-col gap-2.5">
          <p role="status" className="sr-only">
            Loading the listings…
          </p>
          {[0, 1, 2].map((k) => (
            <Skeleton key={k} className="h-21 rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          <p role="status" className="sr-only">
            {view.q && !busy ? `${data.totalItems === 1 ? "1 listing" : `${data.totalItems} listings`} found` : ""}
          </p>
          {data.items.length === 0 ? (
            <Empty view={view} pastTheEnd={data.totalItems > 0} />
          ) : (
            <div aria-busy={busy || undefined} className={cn("flex flex-col gap-2.5 transition-opacity duration-150", busy && "opacity-60")}>
              <p className="type-body-xs text-text-secondary">{ORDER_TEXT[view.tab]}</p>
              <ul className="flex flex-col gap-2.5">
                {data.items.map((row) => (
                  <QueueCard key={row.product.id} row={row} tab={view.tab} href={moderationHref(view, row.product.id)} current={row.product.id === selected} />
                ))}
              </ul>
              {data.totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="type-body-xs text-text-secondary">{showingText(data)}</p>
                  <PrevNext label="Listing pages" page={view.page} totalPages={data.totalPages} href={(page) => moderationHref({ ...view, page })} />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function QueueCard({ row, tab, href, current }: { row: QueueRow; tab: ModerationTab; href: string; current: boolean }) {
  const { line, badge } = queueLook(row, tab);
  return (
    <li>
      <Link
        to={href}
        aria-current={current ? "true" : undefined}
        className={cn("flex items-center gap-3 rounded-lg bg-bg-page p-3", current ? "inset-ring-2 inset-ring-border-focus" : "inset-ring inset-ring-border-default hover:bg-bg-muted")}
      >
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-bg-muted text-icon-secondary">
          {row.product.imageUrl ? <img src={row.product.imageUrl} alt="" loading="lazy" className={SQUARE_PHOTO} /> : <Icon name="package" size={22} />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="w-full truncate type-label-m text-text-primary">{row.product.title}</span>
          <span className="w-full truncate type-body-xs text-text-secondary">{line}</span>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </span>
      </Link>
    </li>
  );
}

function Empty({ view, pastTheEnd }: { view: ModerationView; pastTheEnd: boolean }) {
  if (pastTheEnd) return <EmptyList icon="package" title={`There's nothing on page ${view.page}`} message="The listings fit on fewer pages." action={{ label: "Go to page 1", to: moderationHref({ ...view, page: 1 }) }} />;
  return <EmptyList icon="package" {...emptyText(view)} action={view.q ? { label: "Clear the search", to: moderationHref({ ...view, q: "", page: 1 }) } : undefined} />;
}
