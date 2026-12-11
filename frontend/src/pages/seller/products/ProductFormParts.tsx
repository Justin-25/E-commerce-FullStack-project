import { useId, useRef, useState, type ChangeEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { cn } from "@/lib/cn";
import { SQUARE_PHOTO } from "@/lib/photo";
import { formatList, UPLOAD_RULES } from "@/seller/uploads";
import { CARD } from "../onboarding/OnboardingParts";
import { focusSoon, type FormKit, type PhotoUploads } from "./productFormKit";
import { blankSpec, blankVariant, commonPrice, dropRow, MAX_PHOTOS, MAX_SPECS, MAX_VARIANTS, type VariantRow } from "./productFormState";

/**
 * Figma Seller Center card: white, 1 px border, radius 16, 24 inside (20 on phones), an H4 title and things on its right.
 * It's a size container: its tables are tables only when the card is wide enough (576 px), a card per row otherwise.
 */
export function Section({ title, aside, gap = "gap-3", children }: { title: string; aside?: ReactNode; gap?: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn(CARD, "@container flex flex-col p-5 sm:p-6", gap)}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={titleId} className="type-heading-h4 text-text-primary">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A card's own message (no photo, no variant), next to what fixes it. */
export function SectionError({ id, children }: { id: string; children: string | undefined }) {
  if (!children) return null;
  return (
    <p id={id} className="flex items-center gap-1.5 type-body-xs text-text-danger">
      <Icon name="circle-x" size={14} className="shrink-0" />
      {children}
    </p>
  );
}

const helper = "type-body-xs text-text-secondary";

// ---- table cells (the Variants and Specifications tables) ----

type CellProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "prefix"> & {
  id: string;
  /** The column's name: visible above the field on phones, read out on every screen. */
  label: string;
  /** Which row, for screen readers ("of Midnight Black"). */
  row: string;
  error?: string;
  prefix?: string;
  align?: "left" | "right";
};

/** A compact field (40 tall) for a table cell; in a narrow card its label shows above it (the table becomes a card per row). */
function Cell({ id, label, row, error, prefix, align = "left", className, disabled, ...rest }: CellProps) {
  const noteId = `${id}-note`;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <label htmlFor={id} className="type-label-xs text-text-secondary @xl:sr-only">
        {label}
        <span className="sr-only"> of {row}</span>
      </label>
      <div
        className={cn(
          "flex h-10 items-center gap-1 rounded-lg px-3",
          error ? "inset-ring-[1.5px] inset-ring-border-danger" : "inset-ring inset-ring-border-strong",
          "focus-within:inset-ring-2 focus-within:inset-ring-border-focus",
          disabled ? "bg-bg-muted" : "bg-bg-page"
        )}
      >
        {prefix && (
          <span aria-hidden className="type-body-s text-text-secondary">
            {prefix}
          </span>
        )}
        <input
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? noteId : undefined}
          className={cn(
            "h-full w-full min-w-0 bg-transparent type-body-s text-text-primary outline-none placeholder:text-text-muted disabled:cursor-not-allowed",
            align === "right" && "text-right"
          )}
          {...rest}
        />
      </div>
      {error && (
        <p id={noteId} className="flex items-start gap-1 type-body-xs text-text-danger">
          <Icon name="circle-x" size={14} className="mt-px shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Figma's table head (in a wide card; a visual copy of the labels, which each field also has for screen readers). */
function TableHead({ grid, columns }: { grid: string; columns: { name: string; right?: boolean }[] }) {
  return (
    <div aria-hidden className={cn("hidden gap-2 border-b border-border-default bg-bg-subtle px-3 py-2.5 @xl:grid", grid)}>
      {columns.map((c, i) => (
        <span key={i} className={cn("truncate type-label-xs text-text-secondary", c.right && "text-right")}>
          {c.name}
        </span>
      ))}
    </div>
  );
}

/** A row's remove button: an icon in the table, "Remove" with the icon in a narrow card. */
function RemoveRow({ id, label, onClick, className }: { id: string; label: string; onClick: () => void; className?: string }) {
  return (
    <Button id={id} variant="ghost" size="s" icon="trash" aria-label={label} title={label} onClick={onClick} className={cn("justify-self-end @xl:mt-1 @xl:size-8 @xl:px-0", className)}>
      <span className="@xl:sr-only">Remove</span>
    </Button>
  );
}

// ---- Photos ----

/** Figma "Photos": 112 px tiles, the first is the cover; Make cover, Move left / right and Remove buttons (no dragging). */
export function PhotosCard({ kit, up }: { kit: FormKit; up: PhotoUploads }) {
  const { form, errors, change, id, disabled } = kit;
  const input = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState("");
  const count = form.photos.length + up.uploads.length;
  const room = MAX_PHOTOS - count;
  const last = form.photos.length - 1;
  const noteId = `${id("photos")}-note`;
  const button = (key: string, action: string) => `${id("photos")}-${key}-${action}`;

  const move = (from: number, to: number, focus: string[]) => {
    const photo = form.photos[from];
    if (!photo) return;
    change(["photos"], (f) => {
      const photos = f.photos.filter((_, i) => i !== from);
      photos.splice(to, 0, photo);
      return { ...f, photos };
    });
    setSaid(to === 0 ? `Photo ${from + 1} is now the cover.` : `Photo ${from + 1} moved to place ${to + 1} of ${form.photos.length}.`);
    focusSoon(...focus.map((a) => button(photo.key, a)));
  };
  const remove = (i: number) => {
    const next = form.photos[i + 1] ?? form.photos[i - 1];
    change(["photos"], (f) => ({ ...f, photos: f.photos.filter((_, j) => j !== i) }));
    setSaid(`Photo ${i + 1} removed.`);
    focusSoon(...(next ? [button(next.key, "remove")] : []), id("photos"));
  };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    up.add([...(e.target.files ?? [])], room);
    e.target.value = ""; // the same file can be chosen again
  };

  return (
    <Section title="Photos" aside={<span className={helper}>{`${count} of ${MAX_PHOTOS}`}</span>}>
      <ul className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
        {form.photos.map((p, i) => (
          <li key={p.key} className="flex flex-col gap-1.5 sm:w-28">
            <div className="relative overflow-hidden rounded-lg bg-bg-muted after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:inset-ring after:inset-ring-border-default">
              <img src={p.url} alt={i === 0 ? `Photo 1 (cover)` : `Photo ${i + 1}`} className={SQUARE_PHOTO} />
              {i === 0 ? (
                <Badge className="absolute top-1.5 left-1.5 shadow-sm">Cover</Badge>
              ) : (
                !disabled && (
                  <button
                    id={button(p.key, "cover")}
                    type="button"
                    onClick={() => move(i, 0, ["right", "left"])}
                    className="absolute top-1.5 left-1.5 rounded-full bg-bg-page/90 px-2 py-1 type-label-xs text-text-primary shadow-sm hover:bg-bg-page"
                  >
                    {/* The visible words first, so "click Make cover" works with voice control too. */}
                    Make cover<span className="sr-only">{` (photo ${i + 1})`}</span>
                  </button>
                )
              )}
            </div>
            {!disabled && (
              <div className="flex items-center justify-between">
                <IconButton id={button(p.key, "left")} size="s" icon="chevron-left" label={`Move photo ${i + 1} left`} disabled={i === 0} onClick={() => move(i, i - 1, ["left", "right"])} />
                <IconButton id={button(p.key, "right")} size="s" icon="chevron-right" label={`Move photo ${i + 1} right`} disabled={i === last} onClick={() => move(i, i + 1, ["right", "left"])} />
                <IconButton id={button(p.key, "remove")} size="s" icon="trash" label={`Remove photo ${i + 1}`} onClick={() => remove(i)} />
              </div>
            )}
          </li>
        ))}
        {up.uploads.map((u) => (
          <li key={u.key} aria-busy="true" className="flex flex-col gap-1.5 sm:w-28">
            <div className="relative overflow-hidden rounded-lg bg-bg-muted">
              <img src={u.url} alt="" className={cn(SQUARE_PHOTO, "opacity-50")} />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-bg-page/90 py-1 type-label-xs text-text-primary">
                <Icon name="loader" size={14} />
                Uploading…
              </span>
            </div>
          </li>
        ))}
        {!disabled && room > 0 && (
          <li className="sm:w-28">
            <button
              id={id("photos")}
              type="button"
              onClick={() => input.current?.click()}
              aria-describedby={errors.photos ? noteId : undefined}
              className={cn(
                "flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-dashed type-label-s text-text-primary hover:bg-bg-subtle",
                errors.photos ? "border-border-danger" : "border-border-strong"
              )}
            >
              <Icon name="plus" size={22} />
              Add<span className="sr-only"> photos</span>
            </button>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple tabIndex={-1} aria-hidden className="sr-only" onChange={onPick} />
          </li>
        )}
      </ul>
      <SectionError id={noteId}>{errors.photos}</SectionError>
      {up.problems.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1">
          {up.problems.map((p, i) => (
            <li key={i} className="flex items-start gap-1.5 type-body-xs text-text-danger">
              <Icon name="circle-x" size={14} className="mt-px shrink-0" />
              {p}
            </li>
          ))}
        </ul>
      )}
      <p className={helper}>{`${formatList(UPLOAD_RULES.product_photo.formats)} · max 5 MB each · the first photo is the cover`}</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </Section>
  );
}

// ---- Variants ----

const VARIANT_GRID = "@xl:grid-cols-[minmax(0,1fr)_104px_76px_168px_32px]";

/** Figma "Variants": what they differ by (Color, Size…), then a row each with its price, stock and SKU. */
export function VariantsCard({ kit }: { kit: FormKit }) {
  const { form, errors, change, setErrors, id, disabled } = kit;
  const [said, setSaid] = useState("");
  const label = form.variantLabel.trim() || "Name";
  const rowName = (r: VariantRow, i: number) => r.name.trim() || `variant ${i + 1}`;
  const removeId = (i: number) => `${id(`variants.${i}`)}-remove`;
  const noteId = `${id("variants")}-note`;

  const set = (i: number, key: "name" | "price" | "stock" | "sku") => (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    change([`variants.${i}.${key}`, "variants", ...(key === "price" ? ["compareAt"] : [])], (f) => {
      const variants = f.variants.map((r, j) => (j === i ? { ...r, [key]: value } : r));
      return key === "price" ? { ...f, variants, price: commonPrice(variants) ?? "" } : { ...f, variants };
    });
  };
  const add = () => {
    change(["variants"], (f) => ({ ...f, variants: [...f.variants, blankVariant(f.price)] }));
    focusSoon(id(`variants.${form.variants.length}.name`));
  };
  const remove = (i: number) => {
    const r = form.variants[i];
    change([], (f) => {
      const variants = f.variants.filter((_, j) => j !== i);
      return { ...f, variants, price: variants.length ? (commonPrice(variants) ?? "") : f.price };
    });
    setErrors((e) => dropRow(e, "variants", i));
    if (r) setSaid(`${rowName(r, i)} removed.`);
    focusSoon(removeId(i), removeId(i - 1), id("variants"));
  };

  return (
    <Section
      title="Variants"
      aside={
        !disabled && (
          <Button id={id("variants")} variant="ghost" size="s" icon="plus" onClick={add} disabled={form.variants.length >= MAX_VARIANTS} aria-describedby={errors.variants ? noteId : undefined}>
            Add variant
          </Button>
        )
      }
    >
      <FormField
        id={id("variantLabel")}
        label="Variants differ by"
        helper="Color, Size, Model… Shoppers pick one on the product page"
        value={form.variantLabel}
        onChange={(e) => {
          const value = e.target.value;
          change(["variantLabel"], (f) => ({ ...f, variantLabel: value }));
        }}
        error={errors.variantLabel}
        maxLength={30}
        disabled={disabled}
      />
      <SectionError id={noteId}>{errors.variants}</SectionError>
      {form.variants.length === 0 ? (
        <p className="type-body-s text-text-secondary">No variants yet. Add one with its price and stock.</p>
      ) : (
        <div className="@xl:overflow-hidden @xl:rounded-lg @xl:border @xl:border-border-default">
          <TableHead grid={VARIANT_GRID} columns={[{ name: label }, { name: "Price", right: true }, { name: "Stock", right: true }, { name: "SKU" }, { name: "" }]} />
          <ul className="flex flex-col gap-3 @xl:gap-0">
            {form.variants.map((r, i) => {
              const row = rowName(r, i);
              const f = (k: string) => id(`variants.${i}.${k}`);
              return (
                <li
                  key={r.key}
                  className={cn(
                    "grid grid-cols-2 items-start gap-3 rounded-lg border border-border-default p-3",
                    "@xl:gap-2 @xl:rounded-none @xl:border-x-0 @xl:border-t-0 @xl:px-3 @xl:py-2.5 @xl:last:border-b-0",
                    VARIANT_GRID
                  )}
                >
                  <Cell id={f("name")} label={label} row={`variant ${i + 1}`} value={r.name} onChange={set(i, "name")} error={errors[`variants.${i}.name`]} maxLength={100} disabled={disabled} className="col-span-2 @xl:col-span-1" />
                  <Cell id={f("price")} label="Price" row={row} prefix="₱" align="right" inputMode="decimal" value={r.price} onChange={set(i, "price")} error={errors[`variants.${i}.price`]} disabled={disabled} />
                  <Cell id={f("stock")} label="Stock" row={row} align="right" inputMode="numeric" value={r.stock} onChange={set(i, "stock")} error={errors[`variants.${i}.stock`]} disabled={disabled} />
                  <Cell id={f("sku")} label="SKU" row={row} value={r.sku} onChange={set(i, "sku")} error={errors[`variants.${i}.sku`]} maxLength={64} autoCapitalize="characters" spellCheck={false} disabled={disabled} className="col-span-2 @xl:col-span-1" />
                  {!disabled && <RemoveRow id={removeId(i)} label={`Remove ${row}`} onClick={() => remove(i)} className="col-span-2 @xl:col-span-1" />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className={helper}>Leave SKU empty and we'll make one up</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </Section>
  );
}

// ---- Specifications ----

const SPEC_GRID = "@xl:grid-cols-[200px_minmax(0,1fr)_32px]";

/** Figma "Specifications": label and value rows for the product page's Specifications tab. */
export function SpecsCard({ kit }: { kit: FormKit }) {
  const { form, errors, change, setErrors, id, disabled } = kit;
  const [said, setSaid] = useState("");
  const removeId = (i: number) => `${id(`specs.${i}`)}-remove`;
  const set = (i: number, key: "label" | "value") => (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    change([`specs.${i}.${key}`], (f) => ({ ...f, specs: f.specs.map((s, j) => (j === i ? { ...s, [key]: value } : s)) }));
  };
  const add = () => {
    change([], (f) => ({ ...f, specs: [...f.specs, blankSpec()] }));
    focusSoon(id(`specs.${form.specs.length}.label`));
  };
  const remove = (i: number) => {
    const s = form.specs[i];
    change([], (f) => ({ ...f, specs: f.specs.filter((_, j) => j !== i) }));
    setErrors((e) => dropRow(e, "specs", i));
    setSaid(`${s?.label.trim() || `Specification ${i + 1}`} removed.`);
    focusSoon(removeId(i), removeId(i - 1), id("specs"));
  };

  return (
    <Section
      title="Specifications"
      aside={
        !disabled && (
          <Button id={id("specs")} variant="ghost" size="s" icon="plus" onClick={add} disabled={form.specs.length >= MAX_SPECS}>
            Add specification
          </Button>
        )
      }
    >
      {form.specs.length === 0 ? (
        <p className="type-body-s text-text-secondary">No specifications yet, like Battery life · 40 hours.</p>
      ) : (
        <div className="@xl:overflow-hidden @xl:rounded-lg @xl:border @xl:border-border-default">
          <TableHead grid={SPEC_GRID} columns={[{ name: "Label" }, { name: "Value" }, { name: "" }]} />
          <ul className="flex flex-col gap-3 @xl:gap-0">
            {form.specs.map((s, i) => {
              const row = s.label.trim() || `specification ${i + 1}`;
              return (
                <li
                  key={s.key}
                  className={cn(
                    "grid grid-cols-1 items-start gap-3 rounded-lg border border-border-default p-3",
                    "@xl:gap-2 @xl:rounded-none @xl:border-x-0 @xl:border-t-0 @xl:px-3 @xl:py-2.5 @xl:last:border-b-0",
                    SPEC_GRID
                  )}
                >
                  <Cell id={id(`specs.${i}.label`)} label="Label" row={`specification ${i + 1}`} value={s.label} onChange={set(i, "label")} error={errors[`specs.${i}.label`]} maxLength={40} disabled={disabled} />
                  <Cell id={id(`specs.${i}.value`)} label="Value" row={row} value={s.value} onChange={set(i, "value")} error={errors[`specs.${i}.value`]} maxLength={200} disabled={disabled} />
                  {!disabled && <RemoveRow id={removeId(i)} label={`Remove ${row}`} onClick={() => remove(i)} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className={helper}>{`Shown on the product page's Specifications tab · up to ${MAX_SPECS}`}</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </Section>
  );
}
