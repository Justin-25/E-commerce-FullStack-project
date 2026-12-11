import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ChangeEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { ApiError, api, unwrap } from "@/api/client";
import { useCategories } from "@/catalog/useCategories";
import { Icon } from "@/components/icons/Icon";
import { PageActions } from "@/components/layout/PageActions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { LoadError } from "@/pages/account/security/parts";
import { problem } from "@/pages/account/security/securityApi";
import { FormError } from "@/pages/auth/parts";
import { onboardingKey, useOnboarding } from "../onboarding/onboardingApi";
import { CARD } from "../onboarding/OnboardingParts";
import type { SellerStore } from "../onboarding/onboardingState";
import { useLeaveGuard } from "../onboarding/useLeaveGuard";
import { productKey, useDeleteProduct, useSaveProduct, useSellerProduct } from "./productFormApi";
import { usePhotoUploads, type FormKit } from "./productFormKit";
import { PhotosCard, Section, SpecsCard, VariantsCard } from "./ProductFormParts";
import {
  activeText,
  buildInput,
  checkForm,
  commonPrice,
  dealLimits,
  errorsFromApi,
  fieldOrder,
  formChanged,
  formFromProduct,
  isBlankVariant,
  isPublished,
  LOW_STOCK,
  MAX_DESCRIPTION,
  MIN_DESCRIPTION,
  newForm,
  parseWhole,
  savedText,
  savingsText,
  stockSummary,
  type Errors,
  type Intent,
  type ProductForm,
  type SellerProduct,
  type SentRows
} from "./productFormState";
import { PRODUCT_STATUS, storeLocked } from "./productsState";
import { StoreNote } from "./StoreNote";

/** Backend lib/delivery.ts: Express costs ₱129 per store package. */
const EXPRESS_FEE_CENTAVOS = 12_900;
const NOTHING_TO_SAVE = "No changes to save.";
/** Phones: Save draft / Publish stay at the bottom of the screen (decided 2026-12-10); Seller Center has no bottom nav. */
const PHONE_BAR =
  "sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-3 border-t border-border-default bg-bg-page px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden";
const COLUMNS = "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-6";

/**
 * /seller/products/new and /seller/products/:id (Figma "Add Product — Desktop"): the product's details, photos,
 * variants and specifications on the left; status, pricing, inventory and shipping in a 360 px column on the right
 * (under them on narrower screens). Save draft needs a title and a category; Publish checks everything, in the API's
 * words, next to each field. A published product only gets Save changes. Edits send the version they loaded, so a
 * change made elsewhere meanwhile isn't overwritten (409 stale → reload).
 */
export default function ProductFormPage() {
  const { id } = useParams();
  const store = useOnboarding().data?.store ?? null;
  const query = useSellerProduct(id);
  // Reload (after "changed elsewhere"): fetch the product again and start the form over from it.
  const [round, setRound] = useState(0);
  const reload = async () => {
    await query.refetch({ throwOnError: true });
    setRound((r) => r + 1);
  };

  if (!id) return storeLocked(store) && store ? <CantAdd store={store} /> : <ProductEditor product={null} store={store} onReload={reload} />;
  if (query.isPending) return <Loading />;
  if (query.isError) {
    const err = query.error;
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return <NotFound />;
    return <LoadError what="this product" onRetry={() => void query.refetch()} />;
  }
  return <ProductEditor key={`${query.data.id}-${round}`} product={query.data} store={store} onReload={reload} />;
}

function ProductEditor({ product, store, onReload }: { product: SellerProduct | null; store: SellerStore | null; onReload: () => Promise<void> }) {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const formId = useId();
  const id = (field: string) => `${formId}-${field}`;

  const [current, setCurrent] = useState(product);
  const [base, setBase] = useState(() => (product ? formFromProduct(product) : newForm()));
  const [form, setForm] = useState(base);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  // After Add product the page moves to the product's own address, and says what the save did there.
  const [said, setSaid] = useState(() => (location.state as { saved?: string } | null)?.saved ?? "");
  const [busy, setBusy] = useState<Intent | null>(null);
  const [stale, setStale] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState("");
  const saveProduct = useSaveProduct();
  const deleteProduct = useDeleteProduct();

  const removed = current?.status === "removed";
  const readOnly = removed || storeLocked(store);
  const published = isPublished(current);

  const change: FormKit["change"] = (fields, next) => {
    setForm(next);
    if (fields.length) setErrors((e) => (fields.some((k) => e[k]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !fields.includes(k))) : e));
  };
  const up = usePhotoUploads(change);
  const changed = formChanged(form, base) || up.uploads.length > 0;
  const guard = useLeaveGuard(!readOnly && changed, "page");
  const kit: FormKit = { form, errors, change, setErrors, id, disabled: readOnly };

  const focusFirst = (found: Errors) => {
    const first = fieldOrder(form).find((k) => found[k]);
    if (first) document.getElementById(id(first))?.focus();
  };
  const showFormError = (message: string) => {
    setFormError(message);
    requestAnimationFrame(() => document.getElementById(id("error"))?.scrollIntoView({ block: "nearest" }));
  };

  /** Some units sold while the seller was editing: the stock the form started from is refreshed, so the next save counts from now. */
  const refreshStock = async (productId: string) => {
    try {
      const fresh = (await unwrap(api.GET("/api/v1/seller/products/{id}", { params: { path: { id: productId } } }))).product;
      setForm((f) => ({
        ...f,
        variants: f.variants.map((r) => {
          const v = r.id ? fresh.variants.find((x) => x.id === r.id) : undefined;
          if (!v) return r;
          const untouched = parseWhole(r.stock) === r.stockWas;
          return { ...r, stockWas: v.stock, stock: untouched ? String(v.stock) : r.stock };
        })
      }));
    } catch {
      // The message next to the stock still says what happened; a reload fixes the rest.
    }
  };

  const failed = (err: unknown, sent: SentRows) => {
    if (err instanceof ApiError) {
      const reason = err.details.reason;
      if (err.status === 409 && reason === "stale") return setStale(true);
      if (err.fields.length) {
        const { errors: fromApi, other } = errorsFromApi(err.fields, sent);
        setErrors(fromApi);
        focusFirst(fromApi);
        if (other.length || !Object.keys(fromApi).length) showFormError(other.join(" ") || err.message);
        if (reason === "stock_changed" && current) void refreshStock(current.id);
        return;
      }
      if (err.status === 403 && reason === "removed_by_vendora") {
        // The page shows it as removed (with the reason) from now on.
        void onReload().catch(() => showFormError(err.message));
        return;
      }
      if (err.status === 403 && (reason === "store_suspended" || reason === "store_rejected")) void client.invalidateQueries({ queryKey: onboardingKey });
    }
    showFormError(problem(err));
  };

  const save = async (intent: Intent) => {
    setSaid("");
    setFormError("");
    if (current && !changed && (published || intent === "draft")) return setSaid(NOTHING_TO_SAVE);
    const found = checkForm(form, intent, new Date(), up.uploads.length);
    setErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    const { body, sent } = buildInput(form, intent, current);
    setBusy(intent);
    try {
      const saved = await saveProduct.mutateAsync({ id: current?.id ?? null, body });
      const message = savedText(saved, intent, published);
      if (!current) {
        // From now on it's an edit: the product's own address (Back goes to the list, not to an empty form).
        guard.release();
        void navigate(`/seller/products/${saved.id}`, { replace: true, state: { saved: message } });
        return;
      }
      const next = formFromProduct(saved); // what the API kept (trimmed, SKUs made up, stock after sales)
      setCurrent(saved);
      setBase(next);
      setForm(next);
      setSaid(message);
    } catch (err) {
      failed(err, sent);
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = () => {
    if (!current) return;
    deleteProduct.mutate(current.id, {
      onSuccess: () => {
        guard.release();
        void navigate("/seller/products", { state: { deleted: `“${current.title}” was deleted.` } });
        setTimeout(() => client.removeQueries({ queryKey: productKey(current.id) }), 0);
      },
      onError: (err) => {
        setDeleting(false);
        if (err instanceof ApiError && err.details.reason === "has_orders") setCurrent({ ...current, canDelete: false });
        setFailure(problem(err));
      }
    });
  };

  const buttons = (phone: boolean) => <SaveButtons phone={phone} published={published} busy={busy} onSave={(intent) => void save(intent)} />;
  return (
    <>
      {!readOnly && <PageActions phone={false}>{buttons(false)}</PageActions>}
      {store && <StoreNote store={store} />}
      {current?.removal && <RemovedNote removal={current.removal} />}
      {/* Always on the page (hidden while empty): a live region has to be there before its words change. */}
      <div role="status" className={said ? undefined : "sr-only"}>
        {said && <Alert tone={said === NOTHING_TO_SAVE ? "info" : "success"} title={said} className={cn(said === NOTHING_TO_SAVE && "bg-bg-page! inset-ring inset-ring-border-default")} />}
      </div>
      {formError && (
        <div id={id("error")}>
          <FormError>{formError}</FormError>
        </div>
      )}

      <form id={formId} noValidate onSubmit={(e) => e.preventDefault()} className={COLUMNS}>
        <div className="flex min-w-0 flex-col gap-5">
          <BasicCard kit={kit} product={current} />
          <PhotosCard kit={kit} up={up} />
          <VariantsCard kit={kit} />
          <SpecsCard kit={kit} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <StatusCard kit={kit} product={current} onDelete={() => setDeleting(true)} />
          <PricingCard kit={kit} />
          <InventoryCard kit={kit} />
          <ShippingCard kit={kit} shipsFrom={current?.shipsFrom ?? store?.shipsFrom ?? null} />
        </div>
      </form>

      {!readOnly && (
        <div className={PHONE_BAR}>
          {said && (
            <p aria-hidden className={cn("flex basis-full items-center gap-1.5 type-body-xs", said === NOTHING_TO_SAVE ? "text-text-secondary" : "text-text-success")}>
              {said !== NOTHING_TO_SAVE && <Icon name="circle-check" size={14} className="shrink-0" />}
              {said}
            </p>
          )}
          {buttons(true)}
        </div>
      )}

      <Modal
        open={stale}
        onOpenChange={setStale}
        icon="rotate-ccw"
        title="This product was changed elsewhere"
        description="It was changed in another tab or by someone else after you opened it. Reload to see the latest version, then make your changes again (the ones on this page aren't saved)."
        cancelLabel="Keep editing"
        confirmLabel="Reload"
        busy={reloading}
        onConfirm={() => {
          setReloading(true);
          onReload().catch(() => {
            setReloading(false);
            setStale(false);
            showFormError("We couldn't reload the product. Check your connection and try again.");
          });
        }}
      />
      {current && (
        <Modal
          open={deleting}
          onOpenChange={setDeleting}
          tone="danger"
          icon="trash"
          title="Delete this product?"
          description={`“${current.title}” and its photos will be deleted. This can't be undone.`}
          confirmLabel="Delete product"
          busy={deleteProduct.isPending}
          onConfirm={confirmDelete}
        />
      )}
      <Modal open={failure !== ""} onOpenChange={() => setFailure("")} tone="danger" title="That didn't work" description={failure} />
      {guard.modal}
    </>
  );
}

/** Desktop: Figma's top-bar buttons (Ghost "Save draft", Primary "Publish"); phones: the same, side by side at the bottom. */
function SaveButtons({ phone, published, busy, onSave }: { phone: boolean; published: boolean; busy: Intent | null; onSave: (intent: Intent) => void }) {
  const wide = phone ? "flex-1" : undefined;
  if (published)
    return (
      <Button variant="primary" size="m" className={wide} busy={busy === "publish"} disabled={busy !== null} onClick={() => onSave("publish")}>
        Save changes
      </Button>
    );
  return (
    <>
      <Button variant={phone ? "outline" : "ghost"} size="m" className={wide} busy={busy === "draft"} disabled={busy !== null} onClick={() => onSave("draft")}>
        Save draft
      </Button>
      <Button variant="primary" size="m" className={wide} busy={busy === "publish"} disabled={busy !== null} onClick={() => onSave("publish")}>
        Publish
      </Button>
    </>
  );
}

type Field = keyof Pick<ProductForm, "title" | "category" | "description" | "compareAt" | "dealEnds" | "weight">;
/** An input's change handler for a plain text field (and the messages it clears). */
const setter =
  (kit: FormKit, field: Field, alsoClears: string[] = []) =>
  (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    kit.change([field, ...alsoClears], (f) => ({ ...f, [field]: value }));
  };

/** Figma "Basic information": title, category (Department › Sub-category; only those can be chosen), description. */
function BasicCard({ kit, product }: { kit: FormKit; product: SellerProduct | null }) {
  const { form, errors, id, disabled } = kit;
  const categories = useCategories();
  const list = categories.data ?? [];
  const known = list.some((c) => c.slug === form.category || c.children.some((s) => s.slug === form.category));
  const saved = product?.category;
  return (
    <Section title="Basic information" gap="gap-4">
      <FormField id={id("title")} label="Product title" value={form.title} onChange={setter(kit, "title")} error={errors.title} maxLength={200} disabled={disabled} />
      <SelectField
        id={id("category")}
        label="Category"
        value={form.category}
        onChange={setter(kit, "category")}
        error={errors.category}
        helper={categories.isError ? "We couldn't load the categories. Reload the page to try again." : undefined}
        disabled={disabled}
      >
        <option value="" disabled>
          Choose a category
        </option>
        {/* While the list loads (or if it no longer has it), the product's own category still shows. */}
        {saved && form.category === saved.slug && !known && <option value={saved.slug}>{saved.parent ? `${saved.parent.name} › ${saved.name}` : saved.name}</option>}
        {list.map((c) =>
          c.children.length ? (
            <optgroup key={c.slug} label={c.name}>
              {c.children.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {`${c.name} › ${s.name}`}
                </option>
              ))}
            </optgroup>
          ) : (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          )
        )}
      </SelectField>
      <TextAreaField
        id={id("description")}
        label="Description"
        rows={5}
        value={form.description}
        onChange={setter(kit, "description")}
        error={errors.description}
        helper={`At least ${MIN_DESCRIPTION} characters to publish · up to 5,000`}
        maxLength={MAX_DESCRIPTION}
        disabled={disabled}
      />
    </Section>
  );
}

/** Figma "Status": the Active toggle; on the edit page, Delete product (only one that never sold). */
function StatusCard({ kit, product, onDelete }: { kit: FormKit; product: SellerProduct | null; onDelete: () => void }) {
  const { form, change, id, disabled } = kit;
  const status = product ? PRODUCT_STATUS[product.status] : null;
  return (
    <Section title="Status" aside={status && <Badge variant={status.variant}>{status.label}</Badge>}>
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p id={id("active-label")} className="type-label-m text-text-primary">
            Active
          </p>
          <p id={id("active-note")} className="type-body-xs text-text-secondary">
            {activeText(form.active, isPublished(product))}
          </p>
        </div>
        <Toggle
          checked={form.active}
          onCheckedChange={(on) => change([], (f) => ({ ...f, active: on }))}
          aria-labelledby={id("active-label")}
          aria-describedby={id("active-note")}
          disabled={disabled}
        />
      </div>
      {product &&
        !disabled &&
        (product.canDelete ? (
          <Button variant="ghost" size="s" icon="trash" className="self-start" onClick={onDelete}>
            Delete product
          </Button>
        ) : (
          <p className="type-body-xs text-text-secondary">This product has orders, so it can't be deleted. Turn off Active to hide it from shoppers.</p>
        ))}
    </Section>
  );
}

/** Figma "Pricing": Price fills every variant; one compare-at price; the deal's end time. */
function PricingCard({ kit }: { kit: FormKit }) {
  const { form, errors, change, id, disabled } = kit;
  const [limits] = useState(() => dealLimits(new Date()));
  const differ = form.variants.filter((r) => !isBlankVariant(r)).length > 1 && commonPrice(form.variants) === null;
  return (
    <Section title="Pricing">
      <FormField
        id={id("price")}
        label="Price"
        leading="₱"
        inputMode="decimal"
        placeholder={differ ? "Varies by variant" : undefined}
        value={form.price}
        onChange={(e) => {
          const value = e.target.value;
          change(["compareAt", ...form.variants.map((_, i) => `variants.${i}.price`)], (f) => ({ ...f, price: value, variants: f.variants.map((r) => ({ ...r, price: value })) }));
        }}
        helper="Fills every variant; change one in the Variants table"
        disabled={disabled}
      />
      <FormField
        id={id("compareAt")}
        label="Compare-at price (optional)"
        leading="₱"
        inputMode="decimal"
        value={form.compareAt}
        onChange={setter(kit, "compareAt", ["dealEnds"])}
        error={errors.compareAt}
        helper={savingsText(form) ?? "Shown crossed out next to the price"}
        disabled={disabled}
      />
      <FormField
        id={id("dealEnds")}
        type="datetime-local"
        label="Deal ends (optional)"
        min={limits.min}
        max={limits.max}
        value={form.dealEnds}
        onChange={setter(kit, "dealEnds")}
        error={errors.dealEnds}
        helper="Shows a countdown; then the compare-at price is back"
        disabled={disabled}
      />
    </Section>
  );
}

/** Figma "Inventory": the total (worked out from the Variants table) and the low-stock email. */
function InventoryCard({ kit }: { kit: FormKit }) {
  const { form, change, id, disabled } = kit;
  return (
    <Section title="Inventory">
      <FormField id={id("total-stock")} label="Total stock" value={stockSummary(form)} readOnly />
      <Checkbox
        label="Low-stock alert"
        description={`Email me when a variant has fewer than ${LOW_STOCK} left.`}
        checked={form.lowStockAlert}
        onChange={(e) => {
          const on = e.target.checked;
          change([], (f) => ({ ...f, lowStockAlert: on }));
        }}
        disabled={disabled}
      />
    </Section>
  );
}

/** Figma "Shipping": the package weight, where it ships from (the store's setting) and Express. */
function ShippingCard({ kit, shipsFrom }: { kit: FormKit; shipsFrom: string | null }) {
  const { form, errors, change, id, disabled } = kit;
  return (
    <Section title="Shipping">
      <FormField
        id={id("weight")}
        label="Package weight"
        aria-label="Package weight in kg"
        inputMode="decimal"
        placeholder="0.45"
        trailing={<span className="type-body-m text-text-secondary">kg</span>}
        value={form.weight}
        onChange={setter(kit, "weight")}
        error={errors.weight}
        disabled={disabled}
      />
      <FormField id={id("ships-from")} label="Ships from" value={shipsFrom ?? ""} placeholder="Not set yet" helper="From your store details" readOnly />
      <Checkbox
        label={`Offer Express delivery (+${peso(EXPRESS_FEE_CENTAVOS)})`}
        checked={form.expressAvailable}
        onChange={(e) => {
          const on = e.target.checked;
          change([], (f) => ({ ...f, expressAvailable: on }));
        }}
        disabled={disabled}
      />
    </Section>
  );
}

/** Vendora's Moderation team removed it (7d): it stays on the page to look at, with the reason. */
function RemovedNote({ removal }: { removal: NonNullable<SellerProduct["removal"]> }) {
  return (
    <Alert tone="danger" title="Vendora removed this product">
      {removal.reason && <p>Reason: {removal.reason}</p>}
      <p>It's hidden from shoppers and can't be changed. Contact Vendora support if you think this is a mistake.</p>
    </Alert>
  );
}

/** Add product while the store is suspended or was rejected: the API would refuse it. */
function CantAdd({ store }: { store: SellerStore }) {
  return (
    <>
      <StoreNote store={store} />
      <div>
        <ButtonLink to="/seller/products" variant="outline" size="m" icon="chevron-left">
          Back to products
        </ButtonLink>
      </div>
    </>
  );
}

function NotFound() {
  return (
    <section aria-labelledby="product-missing" className={cn(CARD, "flex flex-col items-center gap-3 px-6 py-12 text-center")}>
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="package" size={26} />
      </span>
      <h2 id="product-missing" className="type-heading-h4 text-text-primary">
        This product isn't in your store
      </h2>
      <p className="max-w-md type-body-s text-text-secondary">It may have been deleted, or the link is wrong.</p>
      <ButtonLink to="/seller/products" variant="outline">
        Back to products
      </ButtonLink>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className={COLUMNS}>
      <p role="status" className="sr-only">
        Loading the product…
      </p>
      <div className="flex flex-col gap-5">
        <Skeleton className="h-80 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
      <div className="flex flex-col gap-5">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </div>
  );
}

