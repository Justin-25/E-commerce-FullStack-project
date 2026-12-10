import { useMemo, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useCategories } from "@/catalog/useCategories";
import { Icon } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { buttonClass, iconButtonClass } from "@/components/ui/buttonStyles";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { LoadError } from "@/pages/account/security/parts";
import { Thumb } from "@/pages/orders/OrderParts";
import { useOnboarding } from "../onboarding/onboardingApi";
import type { SellerStore } from "../onboarding/onboardingState";
import { useSellerProducts } from "./productsApi";
import {
  ALL_PRODUCTS,
  emptyText,
  filtered,
  parseProductsView,
  PRODUCT_STATUS,
  PRODUCT_TABS,
  productsHref,
  rowName,
  showingText,
  soldText,
  stockView,
  TAB_LABEL,
  tabCount,
  type ProductRow,
  type ProductsView,
  type SellerProductList
} from "./productsState";

const editHref = (row: Pick<ProductRow, "productId">) => `/seller/products/${row.productId}`;

/**
 * /seller/products (Figma "Seller Products — Desktop"; the phone layout, a card per row, decided 2026-12-10). One row
 * per variant, newest products first, 20 a page, with the tabs All / Active / Drafts / Out of stock, a search by name or
 * SKU and a category filter. They're all in the address, so Back, reload and shared links work (the top bar's search
 * lands here too). "Add product" sits in the top bar (beside the title on phones).
 */
export default function ProductsPage() {
  const [params] = useSearchParams();
  const view = useMemo(() => parseProductsView(params), [params]);
  const list = useSellerProducts(view);
  const store = useOnboarding().data?.store ?? null;
  const locked = store?.status === "SUSPENDED" || store?.status === "REJECTED";
  const data = list.data;
  return (
    <>
      {!locked && (
        <PageActions>
          <ButtonLink to="/seller/products/new" variant="primary" size="m" icon="plus">
            Add product
          </ButtonLink>
        </PageActions>
      )}
      {store && <StoreNote store={store} />}
      <Filters view={view} counts={data?.counts} />
      {data ? (
        <Results view={view} data={data} busy={list.isPlaceholderData} locked={locked} />
      ) : list.isError ? (
        <LoadError what="your products" onRetry={() => void list.refetch()} />
      ) : (
        <Loading />
      )}
    </>
  );
}

/** Why shoppers can't see the products (yet): the store is under review, suspended or wasn't approved. */
function StoreNote({ store }: { store: SellerStore }) {
  if (store.status === "PENDING" || store.status === "CHANGES_REQUESTED")
    return (
      // White with a border: the info tone's grey is Seller Center's page colour (`!`: cn doesn't drop the tone's own).
      <Alert title="Your products go live once your store is approved" className="bg-bg-page! inset-ring inset-ring-border-default">
        {store.status === "PENDING" ? (
          "Shoppers can't see them yet. We review new stores in 1–2 business days."
        ) : (
          <>
            Our review team asked for changes.{" "}
            <Link to="/seller/store" className="underline">
              See Store settings
            </Link>
            .
          </>
        )}
      </Alert>
    );
  if (store.status === "SUSPENDED")
    return (
      <Alert tone="warning" title="Your store is suspended">
        Your products are hidden from shoppers and can't be changed until the suspension ends.
      </Alert>
    );
  if (store.status === "REJECTED")
    return (
      <Alert tone="danger" title="Your store wasn't approved">
        Products can't be added or changed.
      </Alert>
    );
  return null;
}

/** Figma: the tabs on the left, then the search (280 wide) and the category menu; on phones one under the other. */
function Filters({ view, counts }: { view: ProductsView; counts: SellerProductList["counts"] | undefined }) {
  const navigate = useNavigate();
  const go = (next: Partial<ProductsView>) => void navigate(productsHref({ ...view, ...next, page: 1 }));
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() });
  };
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
      <LinkTabs
        label="Product status"
        className="min-w-0 lg:flex-1"
        countOnPhones
        tabs={PRODUCT_TABS.map((tab) => ({ key: tab, to: productsHref({ ...view, tab, page: 1 }), label: TAB_LABEL[tab], count: tabCount(tab, counts), current: tab === view.tab }))}
      />
      <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0 lg:pb-1">
        {/* Keyed by the search, so Back (another search in the address) shows that search in the box. */}
        <form key={view.q} role="search" onSubmit={onSearch} className="sm:flex-1 lg:w-70 lg:flex-none">
          <SearchInput
            name="q"
            size="s"
            label="Search your products"
            placeholder="Search by name or SKU"
            defaultValue={view.q}
            maxLength={100}
            enterKeyHint="search"
            onChange={(e) => {
              // Emptied (its × or the keyboard): the tab's products again.
              if (e.currentTarget.value === "" && view.q) go({ q: "" });
            }}
          />
        </form>
        <CategoryFilter value={view.category} onChange={(category) => go({ category })} />
      </div>
    </div>
  );
}

/** Figma's "All categories" menu: each department, then its sub-categories (a department includes them all). */
function CategoryFilter({ value, onChange }: { value: string; onChange: (slug: string) => void }) {
  const categories = useCategories();
  return (
    <div className="relative flex items-center sm:w-56">
      <label htmlFor="product-category" className="sr-only">
        Category
      </label>
      <select
        id="product-category"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(buttonClass({ variant: "outline", size: "m" }), "w-full cursor-pointer appearance-none justify-start pr-10 text-left")}
      >
        <option value="">All categories</option>
        {/* A category from a shared link that isn't in the list (yet): still shown, so the menu says what's filtered. */}
        {value && categories.data && !categories.data.some((c) => c.slug === value || c.children.some((s) => s.slug === value)) && <option value={value}>{value}</option>}
        {(categories.data ?? []).map((c) => (
          <optgroup key={c.slug} label={c.name}>
            <option value={c.slug}>All {c.name}</option>
            {c.children.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <Icon name="chevron-down" size={18} className="pointer-events-none absolute right-3.5 text-icon-primary" />
    </div>
  );
}

function Results({ view, data, busy, locked }: { view: ProductsView; data: SellerProductList; busy: boolean; locked: boolean }) {
  return (
    <>
      {(view.q || view.category) && (
        <p role="status" className="sr-only">
          {busy ? "" : `${data.totalItems === 1 ? "1 product" : `${data.totalItems} products`} found`}
        </p>
      )}
      {data.items.length === 0 ? (
        <Empty view={view} pastTheEnd={data.totalItems > 0} locked={locked} />
      ) : (
        <div aria-busy={busy || undefined} className={cn("flex flex-col gap-4 transition-opacity duration-150", busy && "opacity-60")}>
          <ProductTable rows={data.items} tab={view.tab} />
          <ProductCards rows={data.items} />
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="type-body-s text-text-secondary">{showingText(data)}</p>
            <PrevNext view={view} totalPages={data.totalPages} />
          </div>
        </div>
      )}
    </>
  );
}

/** Figma's table (from 768 px): Product, Price, Stock, Sold (30d), Status and an Edit button. */
function ProductTable({ rows, tab }: { rows: ProductRow[]; tab: ProductsView["tab"] }) {
  const th = "px-2 py-3 type-label-xs text-text-secondary";
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border-default bg-bg-page md:block">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Your products{tab === "all" ? "" : `: ${TAB_LABEL[tab]}`}</caption>
        <thead className="bg-bg-subtle">
          <tr className="border-b border-border-default">
            <th scope="col" className={cn(th, "pl-5 text-left")}>
              Product
            </th>
            <th scope="col" className={cn(th, "w-24 text-right")}>
              Price
            </th>
            <th scope="col" className={cn(th, "w-32 text-left")}>
              Stock
            </th>
            <th scope="col" className={cn(th, "w-24 text-right")}>
              Sold (30d)
            </th>
            <th scope="col" className={cn(th, "w-32 text-left")}>
              Status
            </th>
            <th scope="col" className={cn(th, "w-15 pr-5")}>
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const stock = stockView(r);
            const status = PRODUCT_STATUS[r.status];
            return (
              <tr key={r.variantId ?? r.productId} className="border-b border-border-default last:border-b-0">
                <td className="py-3.5 pr-2 pl-5">
                  <div className="flex items-center gap-2.5">
                    <Thumb url={r.image?.url} className="size-11" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="line-clamp-2 type-label-s text-text-primary">{rowName(r)}</p>
                      {r.sku && <p className="truncate type-body-xs text-text-secondary">SKU {r.sku}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-2 py-3.5 text-right type-body-s text-text-primary">{r.priceCentavos === null ? "—" : peso(r.priceCentavos)}</td>
                <td className="px-2 py-3.5">
                  <StockText stock={stock} />
                </td>
                <td className="px-2 py-3.5 text-right type-body-s text-text-primary">{soldText(r)}</td>
                <td className="px-2 py-3.5">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </td>
                <td className="py-3.5 pr-5 pl-2 text-right">
                  <Link to={editHref(r)} aria-label={`Edit ${rowName(r)}`} title="Edit" className={iconButtonClass({ variant: "ghost", size: "s" })}>
                    <Icon name="pencil" size={16} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StockText({ stock }: { stock: ReturnType<typeof stockView> }) {
  if (!stock) return <span className="type-body-s text-text-secondary">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="type-label-s text-text-primary">{stock.text}</span>
      {stock.low && <Badge variant="deal">Low</Badge>}
    </span>
  );
}

/** Phones (decided 2026-12-10): a card per row; the name opens Edit (the whole card is the link's target). */
function ProductCards({ rows }: { rows: ProductRow[] }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {rows.map((r) => {
        const stock = stockView(r);
        const status = PRODUCT_STATUS[r.status];
        return (
          <li key={r.variantId ?? r.productId} className="relative flex items-center gap-3 rounded-xl border border-border-default bg-bg-page p-3.5">
            <Thumb url={r.image?.url} className="size-14" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Link
                to={editHref(r)}
                className="line-clamp-2 type-label-s text-text-primary outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-border-focus"
              >
                {rowName(r)}
              </Link>
              {r.sku && <p className="truncate type-body-xs text-text-secondary">SKU {r.sku}</p>}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="type-label-s text-text-primary">{r.priceCentavos === null ? "No price yet" : peso(r.priceCentavos)}</span>
                <span aria-hidden className="text-text-muted">
                  ·
                </span>
                <StockText stock={stock} />
              </div>
              <span>
                <Badge variant={status.variant}>{status.label}</Badge>
              </span>
            </div>
            <Icon name="pencil" size={16} className="shrink-0 text-icon-secondary" />
          </li>
        );
      })}
    </ul>
  );
}

/** Figma: "Previous" and "Next" (links: each page has its own address). */
function PrevNext({ view, totalPages }: { view: ProductsView; totalPages: number }) {
  if (totalPages <= 1) return null;
  const edge = (page: number, text: string, icon: "chevron-left" | "chevron-right", on: boolean) =>
    on ? (
      <ButtonLink to={productsHref({ ...view, page })} variant="outline" size="s" icon={icon === "chevron-left" ? icon : undefined} trailingIcon={icon === "chevron-right" ? icon : undefined}>
        {text}
      </ButtonLink>
    ) : (
      <span aria-disabled="true" className={cn(buttonClass({ variant: "outline", size: "s" }), "pointer-events-none text-text-muted")}>
        {text}
      </span>
    );
  return (
    <nav aria-label="Product pages" className="flex gap-2">
      {edge(view.page - 1, "Previous", "chevron-left", view.page > 1)}
      {edge(view.page + 1, "Next", "chevron-right", view.page < totalPages)}
    </nav>
  );
}

function Empty({ view, pastTheEnd, locked }: { view: ProductsView; pastTheEnd: boolean; locked: boolean }) {
  const text = pastTheEnd ? { title: `There's nothing on page ${view.page}`, message: "Your products fit on fewer pages." } : emptyText(view);
  return (
    <section aria-labelledby="products-empty" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="package" size={26} />
      </span>
      <h2 id="products-empty" className="type-heading-h4 text-text-primary">
        {text.title}
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">{text.message}</p>
      {pastTheEnd ? (
        <ButtonLink to={productsHref({ ...view, page: 1 })} variant="outline">
          Go to page 1
        </ButtonLink>
      ) : filtered(view) ? (
        <ButtonLink to={productsHref(ALL_PRODUCTS)} variant="outline">
          {view.q || view.category ? "Clear filters" : "See all products"}
        </ButtonLink>
      ) : (
        !locked && (
          <ButtonLink to="/seller/products/new" variant="primary" icon="plus">
            Add your first product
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
        Loading your products…
      </p>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
